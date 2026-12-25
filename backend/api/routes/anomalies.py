"""
Anomaly detection API routes for BehavioralShield
"""
from fastapi import APIRouter, HTTPException, Query, Path
from typing import List, Optional, Dict, Any
from pydantic import BaseModel
from datetime import datetime, timedelta
import pandas as pd

from backend.api.data_loader import get_features, filter_human_users

router = APIRouter()


# Pydantic models
class AnomalyAlert(BaseModel):
    user_id: str
    date: str
    risk_score: float
    risk_level: str
    anomaly_score: float
    explanation: str
    top_contributing_features: List[Dict[str, Any]]


def _get_features_df() -> pd.DataFrame:
    """Get features DataFrame filtered to human users."""
    df = get_features()
    return filter_human_users(df)


def _risk_level_from_score(score: float) -> str:
    """Convert risk score to risk level."""
    if score >= 80:
        return "CRITICAL"
    elif score >= 60:
        return "HIGH"
    elif score >= 30:
        return "MEDIUM"
    else:
        return "LOW"


def _build_explanation(_df: pd.DataFrame, user: str, row: pd.Series) -> tuple[str, List[Dict[str, Any]]]:
    """Build explanation for an anomaly based on top deviating features."""
    user_data = _df[_df['src_user'] == user]
    if user_data.empty:
        return f"User {user} flagged as anomalous on {row['date'].isoformat()}.", []

    # Compute z-scores for each feature
    z_scores = {}
    features_to_check = [
        'auth_count', 'successful_auth_count', 'failed_auth_count', 'success_ratio',
        'unique_source_computers', 'unique_destination_computers', 'unique_destination_users',
        'off_hours_count', 'first_activity_hour', 'last_activity_hour'
    ]

    for feat in features_to_check:
        if feat in user_data.columns:
            mean_val = user_data[feat].mean()
            std_val = user_data[feat].std()
            if std_val == 0:
                std_val = 1.0
            val = row[feat]
            z = (val - mean_val) / std_val
            z_scores[feat] = abs(z)

    # Sort by absolute z-score descending
    top_z = sorted(z_scores.items(), key=lambda x: x[1], reverse=True)[:3]
    top_features = []
    for feat, zval in top_z:
        mean_val = user_data[feat].mean()
        val = row[feat]
        top_features.append({
            "feature": feat,
            "current_value": float(val),
            "baseline_value": float(mean_val),
            "deviation": f"{((val - mean_val) / mean_val * 100) if mean_val != 0 else 0:+.1f}%",
            "contribution": float(zval)
        })

    # Build explanation string
    if len(top_features) == 0:
        explanation = f"User {user} flagged as anomalous on {row['date'].isoformat()}."
    elif len(top_features) == 1:
        feat = top_features[0]
        explanation = f"User {user} flagged due to {feat['feature']} {feat['deviation']} typical level on {row['date'].isoformat()}."
    elif len(top_features) == 2:
        f1 = top_features[0]
        f2 = top_features[1]
        explanation = f"User {user} flagged due to {f1['feature']} {f1['deviation']} and {f2['feature']} {f2['deviation']} typical levels on {row['date'].isoformat()}."
    else:
        f1 = top_features[0]
        f2 = top_features[1]
        f3 = top_features[2]
        explanation = f"User {user} flagged due to {f1['feature']} {f1['deviation']}, {f2['feature']} {f2['deviation']}, and {f3['feature']} {f3['deviation']} typical levels on {row['date'].isoformat()}."

    return explanation, top_features


@router.get("/", response_model=List[AnomalyAlert])
async def get_anomalies(
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
    risk_level: Optional[str] = Query(None, pattern="^(LOW|MEDIUM|HIGH|CRITICAL)$"),
    days: int = Query(0, ge=0, le=3650, description="Number of days to look back (0 = all time)")
):
    """
    Get anomalies with optional filtering.
    """
    try:
        _df = _get_features_df()
    except FileNotFoundError as e:
        raise HTTPException(status_code=503, detail=f"Data artifacts not found: {e}")

    # Add risk_level column
    _df = _df.copy()
    _df['risk_level'] = _df['risk_score'].apply(_risk_level_from_score)

    # Start with all anomalies
    anomalies_df = _df[_df['is_anomaly'] == 1].copy()

    # Ensure date column is proper datetime
    if not pd.api.types.is_datetime64_any_dtype(anomalies_df['date']):
        anomalies_df['date'] = pd.to_datetime(anomalies_df['date'])

    # Apply lookback days filter
    if days > 0:
        max_date = anomalies_df['date'].max()
        min_date = max_date - timedelta(days=days)
        anomalies_df = anomalies_df[anomalies_df['date'] >= min_date]

    # Apply risk level filter
    if risk_level:
        anomalies_df = anomalies_df[anomalies_df['risk_level'] == risk_level]

    # Sort by date descending (newest first) and then by risk_score descending
    anomalies_df = anomalies_df.sort_values(['date', 'risk_score'], ascending=[False, False])

    # Apply pagination
    paginated = anomalies_df.iloc[offset:offset + limit]

    # Build response
    result = []
    for _, row in paginated.iterrows():
        user = row['src_user']
        explanation, top_features = _build_explanation(_df, user, row)

        result.append(AnomalyAlert(
            user_id=row['src_user'],
            date=row['date'].isoformat(),
            risk_score=float(row['risk_score']),
            risk_level=row['risk_level'],
            anomaly_score=float(row['anomaly_score']),
            explanation=explanation,
            top_contributing_features=top_features
        ))

    return result


@router.get("/recent", response_model=List[AnomalyAlert])
async def get_recent_anomalies(
    limit: int = Query(10, ge=1, le=100),
    hours: int = Query(24, ge=1, le=168, description="Look back hours")
):
    """
    Get recent anomalies from the last N hours.
    """
    # Convert hours to days lookback (approx)
    days = max(1, hours // 24)
    return await get_anomalies(limit=limit, offset=0, risk_level=None, days=days)


@router.get("/{user_id}", response_model=List[AnomalyAlert])
async def get_user_anomalies(
    user_id: str = Path(..., description="User identifier"),
    limit: int = Query(20, ge=1, le=100),
    days: int = Query(30, ge=1, le=365, description="Number of days to look back")
):
    """
    Get anomalies for a specific user.
    """
    try:
        _df = _get_features_df()
    except FileNotFoundError as e:
        raise HTTPException(status_code=503, detail=f"Data artifacts not found: {e}")

    # Add risk_level column
    _df = _df.copy()
    _df['risk_level'] = _df['risk_score'].apply(_risk_level_from_score)

    # Filter anomalies for this user
    user_anomalies = _df[(_df['src_user'] == user_id) & (_df['is_anomaly'] == 1)].copy()

    if user_anomalies.empty:
        return []

    # Apply lookback days filter
    if days > 0:
        max_date = user_anomalies['date'].max()
        min_date = max_date - timedelta(days=days)
        user_anomalies = user_anomalies[user_anomalies['date'] >= min_date]

    # Sort by date descending (newest first) and then by risk_score descending
    user_anomalies = user_anomalies.sort_values(['date', 'risk_score'], ascending=[False, False])

    # Apply pagination
    paginated = user_anomalies.iloc[0:limit]

    # Build response
    result = []
    for _, row in paginated.iterrows():
        explanation, top_features = _build_explanation(_df, user_id, row)

        result.append(AnomalyAlert(
            user_id=row['src_user'],
            date=row['date'].isoformat(),
            risk_score=float(row['risk_score']),
            risk_level=row['risk_level'],
            anomaly_score=float(row['anomaly_score']),
            explanation=explanation,
            top_contributing_features=top_features
        ))

    return result