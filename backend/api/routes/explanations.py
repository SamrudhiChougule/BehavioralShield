"""
Explanation API routes for BehavioralShield
"""
from fastapi import APIRouter, HTTPException, Query, Path
from typing import List, Optional, Dict, Any
from pydantic import BaseModel
from datetime import datetime, timedelta, date as dt_date
import pandas as pd

from backend.api.data_loader import get_features, filter_human_users

router = APIRouter()


# Pydantic models
class FeatureExplanation(BaseModel):
    feature_name: str
    feature_description: str
    current_value: float
    baseline_value: float
    absolute_deviation: float
    relative_deviation: float
    z_score: float
    explanation_text: str
    contribution_to_risk: float


class UserExplanationResponse(BaseModel):
    user_id: str
    date: str
    risk_score: float
    risk_level: str
    summary_explanation: str
    detailed_explanation: str
    feature_explanations: List[FeatureExplanation]
    timestamp: str


class ExplanationRequest(BaseModel):
    user_id: str
    date: str
    include_features: Optional[List[str]] = None
    max_features: int = Query(10, ge=1, le=50)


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


FEATURE_DESCRIPTIONS = {
    'auth_count': 'Total authentication count',
    'successful_auth_count': 'Successful authentication count',
    'failed_auth_count': 'Failed authentication count',
    'success_ratio': 'Authentication success ratio',
    'failure_ratio': 'Authentication failure ratio',
    'unique_source_computers': 'Number of unique source computers',
    'unique_destination_computers': 'Number of unique destination computers',
    'unique_destination_users': 'Number of unique destination users',
    'off_hours_count': 'Off-hours authentication count',
    'first_activity_hour': 'First activity hour of day',
    'last_activity_hour': 'Last activity hour of day'
}


def _build_feature_explanations(_df: pd.DataFrame, row: pd.Series, max_features: int = 10, include_features: Optional[List[str]] = None) -> List[FeatureExplanation]:
    """Build feature explanations for a user-day row."""
    # Feature columns (exclude identifiers, target columns, and computed categorical columns)
    feature_cols = [c for c in _df.columns if c not in ['src_user', 'date', 'anomaly_score', 'risk_score', 'risk_level', 'is_anomaly']]

    # Compute global mean and std (using all user-days as baseline)
    global_mean = {feat: _df[feat].mean() for feat in feature_cols}
    global_std = {feat: _df[feat].std() if _df[feat].std() > 0 else 1.0 for feat in feature_cols}

    feature_explanations = []
    for feat in feature_cols:
        val = row[feat]
        mean_val = global_mean[feat]
        std_val = global_std[feat]
        z_score = (val - mean_val) / std_val
        abs_z = abs(z_score)

        # Determine magnitude
        if abs_z < 0.5:
            magnitude = "slightly"
        elif abs_z < 2.0:
            magnitude = "moderately"
        else:
            magnitude = "significantly"
        direction = "above" if z_score > 0 else "below"

        feat_desc = FEATURE_DESCRIPTIONS.get(feat, feat.replace('_', ' ').title())

        # Build explanation text
        exp_text = f"{feat_desc} is {magnitude} {direction} the average level ({z_score:+.2f} std dev)."

        # Contribution to risk
        contribution = min(abs_z * 10, 30)

        feature_explanations.append(FeatureExplanation(
            feature_name=feat,
            feature_description=feat_desc,
            current_value=float(val),
            baseline_value=float(mean_val),
            absolute_deviation=float(val - mean_val),
            relative_deviation=float(((val - mean_val) / mean_val * 100) if mean_val != 0 else 0.0),
            z_score=float(z_score),
            explanation_text=exp_text,
            contribution_to_risk=float(contribution)
        ))

    # Sort by contribution (descending)
    feature_explanations.sort(key=lambda x: x.contribution_to_risk, reverse=True)

    # Apply include_features filter
    if include_features:
        feature_explanations = [f for f in feature_explanations if f.feature_name in include_features]

    # Apply max_features limit
    if len(feature_explanations) > max_features:
        feature_explanations = feature_explanations[:max_features]

    return feature_explanations


def _build_explanation_text(user_id: str, date: str, risk_score: float, risk_level: str, feature_explanations: List[FeatureExplanation]) -> tuple[str, str]:
    """Build summary and detailed explanation strings."""
    top_features = feature_explanations[:3]

    # Summary explanation
    if not top_features:
        summary = f"User {user_id} flagged due to anomalous behavior on {date}."
    elif len(top_features) == 1:
        summary = f"User {user_id} flagged due to {top_features[0].explanation_text.lower()}."
    elif len(top_features) == 2:
        summary = f"User {user_id} flagged due to {top_features[0].explanation_text.lower()} and {top_features[1].explanation_text.lower()}."
    else:
        feature_texts = [f.explanation_text.lower() for f in top_features[:-1]]
        last_feature = top_features[-1].explanation_text.lower()
        summary = f"User {user_id} flagged due to {', '.join(feature_texts)}, and {last_feature}."

    # Detailed explanation
    detailed_parts = [
        f"Behavioral Analysis Report",
        f"========================",
        f"User ID: {user_id}",
        f"Date: {date}",
        f"Risk Score: {risk_score}/100 ({risk_level})",
        f"",
        f"Summary: {summary}",
        f"",
        f"Detailed Feature Analysis:",
    ]
    for i, feat in enumerate(feature_explanations, 1):
        detailed_parts.append(f"{i}. {feat.feature_description}:")
        detailed_parts.append(f"   Current Value: {feat.current_value:.2f}")
        detailed_parts.append(f"   Baseline Value: {feat.baseline_value:.2f}")
        detailed_parts.append(f"   Deviation: {feat.relative_deviation:+.1f}%")
        detailed_parts.append(f"   Explanation: {feat.explanation_text}")
        detailed_parts.append("")
    detailed_parts.extend([
        f"Investigation Recommendations:",
        f"- Review authentication logs for {date}",
        f"- Correlate with other security events from this time period",
        f"- Verify if anomalous behavior corresponds to legitimate business activities",
        f"- Consider temporal factors (weekend, holiday, shift changes)",
        f"- Document findings and escalate if necessary per SOC procedures"
    ])

    detailed = "\n".join(detailed_parts)
    return summary, detailed


@router.post("/", response_model=UserExplanationResponse)
async def generate_explanation(request: ExplanationRequest):
    """
    Generate explanation for a specific user and date.
    If the specified date is not found or is 'latest', automatically resolves
    to the user's highest-risk anomalous event.
    """
    try:
        _df = _get_features_df()
    except FileNotFoundError as e:
        raise HTTPException(status_code=503, detail=f"Data artifacts not found: {e}")

    # Add risk_level if not present
    if 'risk_level' not in _df.columns:
        _df = _df.copy()
        _df['risk_level'] = _df['risk_score'].apply(_risk_level_from_score)

    user_rows = _df[_df['src_user'] == request.user_id]
    if user_rows.empty:
        raise HTTPException(status_code=404, detail=f"User {request.user_id} not found in monitored records")

    row = None
    target_date_str = None

    # Check if a specific valid date was provided
    if request.date and request.date.lower() not in ["latest", "recent", "null", "undefined"]:
        try:
            parsed_date = pd.Timestamp(request.date).date()
            matched = user_rows[user_rows['date'] == parsed_date]
            if not matched.empty:
                row = matched.iloc[0]
                target_date_str = parsed_date.strftime("%Y-%m-%d")
        except Exception:
            pass

    # If specific date wasn't requested or wasn't found in records,
    # intelligently select the user's highest-risk / anomalous day
    if row is None:
        anom_rows = user_rows[user_rows.get('is_anomaly', 0) == 1]
        if not anom_rows.empty:
            sorted_anom = anom_rows.sort_values(by=['risk_score', 'date'], ascending=[False, False])
            row = sorted_anom.iloc[0]
        else:
            sorted_rows = user_rows.sort_values(by=['risk_score', 'date'], ascending=[False, False])
            row = sorted_rows.iloc[0]

        target_date_str = row['date'].strftime("%Y-%m-%d") if hasattr(row['date'], 'strftime') else str(row['date'])[:10]

    user_id = request.user_id
    date = target_date_str
    risk_score = float(row['risk_score'])
    risk_level = _risk_level_from_score(risk_score)

    # Build feature explanations
    feature_explanations = _build_feature_explanations(
        _df, row, max_features=request.max_features, include_features=request.include_features
    )

    # Build explanations
    summary, detailed = _build_explanation_text(user_id, date, risk_score, risk_level, feature_explanations)

    return UserExplanationResponse(
        user_id=user_id,
        date=date,
        risk_score=risk_score,
        risk_level=risk_level,
        summary_explanation=summary,
        detailed_explanation=detailed,
        feature_explanations=feature_explanations,
        timestamp=pd.Timestamp.now().isoformat()
    )


@router.get("/{user_id}/recent", response_model=List[UserExplanationResponse])
async def get_recent_explanations(
    user_id: str = Path(..., description="User identifier"),
    limit: int = Query(5, ge=1, le=50),
    days: int = Query(7, ge=1, le=90, description="Number of days to look back"),
    max_features: int = Query(5, ge=1, le=20)
):
    """
    Get recent explanations for a specific user.
    """
    try:
        _df = _get_features_df()
    except FileNotFoundError as e:
        raise HTTPException(status_code=503, detail=f"Data artifacts not found: {e}")

    # Add risk_level if not present
    if 'risk_level' not in _df.columns:
        _df = _df.copy()
        _df['risk_level'] = _df['risk_score'].apply(_risk_level_from_score)

    # Get user's anomalous days
    user_anomalies = _df[(_df['src_user'] == user_id) & (_df['is_anomaly'] == 1)].copy()
    if user_anomalies.empty:
        return []

    # Sort by date descending
    user_anomalies = user_anomalies.sort_values('date', ascending=False)

    # Apply days lookback
    if days > 0:
        max_date = user_anomalies['date'].max()
        min_date = max_date - timedelta(days=days)
        user_anomalies = user_anomalies[user_anomalies['date'] >= min_date]

    # Limit
    user_anomalies = user_anomalies.head(limit)

    explanations_list = []
    for _, row in user_anomalies.iterrows():
        date_val = row['date']
        try:
            date_str = date_val.strftime('%Y-%m-%d')
        except Exception:
            date_str = str(date_val)[:10]
        req = ExplanationRequest(
            user_id=user_id,
            date=date_str,
            max_features=max_features
        )
        expl = await generate_explanation(req)
        explanations_list.append(expl)

    return explanations_list


@router.get("/{user_id}", response_model=UserExplanationResponse)
async def get_user_explanation(
    user_id: str = Path(..., description="User identifier"),
    max_features: int = Query(10, ge=1, le=50)
):
    """
    Get explanation for a specific user (resolves to top anomalous date).
    """
    request = ExplanationRequest(
        user_id=user_id,
        date="latest",
        max_features=max_features
    )
    return await generate_explanation(request)


@router.get("/{user_id}/{date}", response_model=UserExplanationResponse)
async def get_explanation(
    user_id: str = Path(..., description="User identifier"),
    date: str = Path(..., description="Date in YYYY-MM-DD format or 'latest'"),
    max_features: int = Query(10, ge=1, le=50)
):
    """
    Get explanation for a specific user and date.
    """
    request = ExplanationRequest(
        user_id=user_id,
        date=date,
        max_features=max_features
    )
    return await generate_explanation(request)