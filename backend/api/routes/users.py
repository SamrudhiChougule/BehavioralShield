"""
User-related API routes for BehavioralShield
"""
from fastapi import APIRouter, HTTPException, Query, Path
from typing import List, Optional, Dict, Any
from pydantic import BaseModel
from datetime import datetime, timedelta
import pandas as pd

from backend.api.data_loader import get_features, verify_artifacts_exist, filter_human_users, is_human_user

router = APIRouter()

# Pydantic models for request/response
class UserInfo(BaseModel):
    user_id: str
    first_seen: Optional[str] = None
    last_seen: Optional[str] = None
    total_days: int
    avg_daily_auth: float
    avg_risk_score: float
    max_risk_score: float
    risk_level: str
    current_risk_score: float
    total_anomaly_days: int


def _get_features_df() -> pd.DataFrame:
    """Get features DataFrame filtered to human users only."""
    df = get_features()
    return filter_human_users(df)


def _compute_user_stats(_df: pd.DataFrame) -> pd.DataFrame:
    """Compute user-level statistics from features DataFrame."""
    # Filter to human users first
    _df = filter_human_users(_df)
    user_stats = _df.groupby('src_user').agg(
        first_seen=('date', 'min'),
        last_seen=('date', 'max'),
        total_days=('date', 'nunique'),
        total_auth=('auth_count', 'sum'),
        avg_daily_auth=('auth_count', 'mean'),
        avg_risk_score=('risk_score', 'mean'),
        max_risk_score=('risk_score', 'max'),
        total_anomaly_days=('is_anomaly', 'sum')
    ).reset_index()

    # Convert first_seen and last_seen to datetime
    user_stats['first_seen'] = pd.to_datetime(user_stats['first_seen'])
    user_stats['last_seen'] = pd.to_datetime(user_stats['last_seen'])

    # Determine risk level per user based on average risk score
    def risk_level_from_score(score: float) -> str:
        if score >= 80:
            return "CRITICAL"
        elif score >= 60:
            return "HIGH"
        elif score >= 30:
            return "MEDIUM"
        else:
            return "LOW"

    user_stats['risk_level'] = user_stats['avg_risk_score'].apply(risk_level_from_score)
    user_stats['current_risk_score'] = user_stats['avg_risk_score']

    # Rename src_user to user_id and convert datetime objects to strings
    user_stats = user_stats.rename(columns={'src_user': 'user_id'})
    user_stats['first_seen'] = user_stats['first_seen'].dt.strftime('%Y-%m-%d')
    user_stats['last_seen'] = user_stats['last_seen'].dt.strftime('%Y-%m-%d')

    return user_stats


@router.get("/", response_model=List[UserInfo])
async def get_users(
    limit: int = Query(100, ge=1, le=1000),
    offset: int = Query(0, ge=0),
    risk_level: Optional[str] = Query(None, regex="^(LOW|MEDIUM|HIGH|CRITICAL)$"),
    search: Optional[str] = Query(None, description="Search by user_id"),
    sort_by: Optional[str] = Query("avg_risk_score", regex="^(avg_risk_score|max_risk_score|total_anomaly_days|total_days|last_seen)$"),
    sort_order: Optional[str] = Query("desc", regex="^(asc|desc)$")
):
    """
    Get list of users with optional filtering, search, and sorting.
    """
    try:
        _df = _get_features_df()
    except FileNotFoundError as e:
        raise HTTPException(status_code=503, detail=f"Data artifacts not found: {e}")

    # Compute user stats on demand
    user_stats = _compute_user_stats(_df)

    # Apply search filter
    if search:
        user_stats = user_stats[user_stats['user_id'].str.contains(search, case=False, na=False)]

    # Apply risk level filter
    if risk_level:
        user_stats = user_stats[user_stats['risk_level'] == risk_level]

    # Apply sorting
    ascending = sort_order == "asc"
    user_stats = user_stats.sort_values(by=sort_by, ascending=ascending)

    # Apply pagination
    paginated = user_stats.iloc[offset:offset + limit]

    return paginated.to_dict('records')


@router.get("/{user_id}", response_model=Dict[str, Any])
async def get_user(
    user_id: str = Path(..., description="User identifier")
):
    """
    Get detailed information for a specific user.
    """
    # Validate that the requested user is a human user
    if not is_human_user(user_id):
        raise HTTPException(status_code=404, detail=f"User {user_id} not found")

    try:
        _df = _get_features_df()
    except FileNotFoundError as e:
        raise HTTPException(status_code=503, detail=f"Data artifacts not found: {e}")

    # Find user in features
    user_data = _df[_df['src_user'] == user_id].copy()
    if user_data.empty:
        raise HTTPException(status_code=404, detail=f"User {user_id} not found")

    user_data = user_data.sort_values('date')

    # Compute user stats
    user_stats = _compute_user_stats(_df)
    user_dict = user_stats[user_stats['user_id'] == user_id]
    if user_dict.empty:
        raise HTTPException(status_code=404, detail=f"User {user_id} not found in stats")

    user_dict = user_dict.iloc[0]

    # Build day-by-day records
    day_by_day = []
    for _, row in user_data.iterrows():
        day_by_day.append({
            "date": row['date'].isoformat(),
            "auth_count": int(row['auth_count']),
            "successful_auth_count": int(row['successful_auth_count']),
            "failed_auth_count": int(row['failed_auth_count']),
            "success_ratio": float(row['success_ratio']),
            "unique_source_computers": int(row['unique_source_computers']),
            "unique_destination_computers": int(row['unique_destination_computers']),
            "unique_destination_users": int(row['unique_destination_users']),
            "off_hours_count": int(row['off_hours_count']),
            "first_activity_hour": int(row['first_activity_hour']),
            "last_activity_hour": int(row['last_activity_hour']),
            "risk_score": float(row['risk_score']),
            "is_anomaly": bool(row['is_anomaly'])
        })

    return {
        "user_id": user_id,
        "profile": {
            "first_seen": user_dict['first_seen'],
            "last_seen": user_dict['last_seen'],
            "total_days_observed": int(user_dict['total_days']),
            "total_authentications": int(user_dict['total_auth']),
            "avg_daily_auth": float(user_dict['avg_daily_auth']),
            "avg_risk_score": float(user_dict['avg_risk_score']),
            "max_risk_score": float(user_dict['max_risk_score']),
            "risk_level": user_dict['risk_level'],
            "total_anomaly_days": int(user_dict['total_anomaly_days'])
        },
        "risk_assessment": {
            "current_risk_score": float(user_dict['current_risk_score']),
            "risk_level": user_dict['risk_level'],
            "avg_risk_score": float(user_dict['avg_risk_score']),
            "max_risk_score": float(user_dict['max_risk_score'])
        },
        "day_by_day": day_by_day
    }


@router.get("/{user_id}/timeline")
async def get_user_timeline(
    user_id: str = Path(..., description="User identifier"),
    days: int = Query(90, ge=1, le=365, description="Number of days to look back")
):
    """
    Get daily activity timeline for a specific user.
    Returns records sorted by date descending (newest first).
    """
    # Validate that the requested user is a human user
    if not is_human_user(user_id):
        raise HTTPException(status_code=404, detail=f"User {user_id} not found")

    try:
        _df = _get_features_df()
    except FileNotFoundError as e:
        raise HTTPException(status_code=503, detail=f"Data artifacts not found: {e}")

    # Find user in features
    user_data = _df[_df['src_user'] == user_id].copy()
    if user_data.empty:
        raise HTTPException(status_code=404, detail=f"User {user_id} not found")

    # Sort by date descending (newest first)
    user_data = user_data.sort_values('date', ascending=False)

    # Apply lookback days filter
    if days > 0:
        max_date = user_data['date'].max()
        min_date = max_date - timedelta(days=days)
        user_data = user_data[user_data['date'] >= min_date]

    # Build timeline records
    timeline = []
    for _, row in user_data.iterrows():
        timeline.append({
            "date": row['date'].isoformat(),
            "auth_count": int(row['auth_count']),
            "successful_auth_count": int(row['successful_auth_count']),
            "failed_auth_count": int(row['failed_auth_count']),
            "success_ratio": float(row['success_ratio']),
            "unique_source_computers": int(row['unique_source_computers']),
            "unique_destination_computers": int(row['unique_destination_computers']),
            "unique_destination_users": int(row['unique_destination_users']),
            "off_hours_count": int(row['off_hours_count']),
            "first_activity_hour": int(row['first_activity_hour']),
            "last_activity_hour": int(row['last_activity_hour']),
            "risk_score": float(row['risk_score']),
            "is_anomaly": bool(row['is_anomaly']),
            "anomaly_detected": bool(row['is_anomaly'])  # Alias for frontend compatibility
        })

    return {"timeline": timeline}