"""
Dashboard API routes for BehavioralShield
"""
from fastapi import APIRouter, HTTPException, Query, Path
from typing import List, Optional, Dict, Any
from pydantic import BaseModel
from datetime import datetime, timedelta
import pandas as pd

from backend.api.data_loader import get_features, verify_artifacts_exist, filter_human_users

router = APIRouter()

# Pydantic models
class DashboardSummary(BaseModel):
    total_users_monitored: int
    total_user_days_analyzed: int
    anomalies_detected_today: int
    high_risk_users: int
    medium_risk_users: int
    low_risk_users: int
    risk_distribution: Dict[str, int]
    top_anomalous_users: List[Dict[str, Any]]
    recent_trend: List[Dict[str, Any]]
    system_status: Dict[str, Any]

class ChartData(BaseModel):
    chart_type: str
    title: str
    data: Dict[str, Any]
    last_updated: str


def _get_df() -> pd.DataFrame:
    """Get the features DataFrame with risk_level column, filtered to human users."""
    df = get_features()
    return filter_human_users(df)


def _risk_level(score: float) -> str:
    """Same thresholds used everywhere else in this module."""
    return "CRITICAL" if score >= 80 else "HIGH" if score >= 60 else "MEDIUM" if score >= 30 else "LOW"


@router.get("/summary", response_model=DashboardSummary)
async def get_dashboard_summary():
    """
    Get overall dashboard summary.
    """
    try:
        _df = _get_df()
    except FileNotFoundError as e:
        raise HTTPException(status_code=503, detail=f"Data artifacts not found: {e}")

    # Total users monitored
    total_users_monitored = int(_df['src_user'].nunique())
    # Total user days analyzed
    total_user_days_analyzed = int(len(_df))
    # Anomalies detected today (assuming today is the max date in the data)
    max_date = _df['date'].max()
    today_anomalies = int(_df[(_df['date'] == max_date) & (_df['is_anomaly'] == 1)].shape[0])
    # Risk level counts based on per-user average risk score
    user_avg_risk = _df.groupby('src_user')['risk_score'].mean()
    user_risk_level = user_avg_risk.apply(lambda s: "CRITICAL" if s >= 80 else "HIGH" if s >= 60 else "MEDIUM" if s >= 30 else "LOW")
    high_risk_users = int((user_risk_level == "HIGH").sum())
    medium_risk_users = int((user_risk_level == "MEDIUM").sum())
    low_risk_users = int((user_risk_level == "LOW").sum())
    # Risk distribution (based on per-user average risk score)
    risk_distribution = {
        "LOW": int((user_risk_level == "LOW").sum()),
        "MEDIUM": int((user_risk_level == "MEDIUM").sum()),
        "HIGH": int((user_risk_level == "HIGH").sum()),
        "CRITICAL": int((user_risk_level == "CRITICAL").sum())
    }
    # Top anomalous users (by average risk score)
    top_anomalous = user_avg_risk.nlargest(5).reset_index()
    top_anomalous_users = []
    for _, row in top_anomalous.iterrows():
        top_anomalous_users.append({
            "user_id": row['src_user'],
            "risk_score": float(row['risk_score']),
            "risk_level": "CRITICAL" if row['risk_score'] >= 80 else "HIGH" if row['risk_score'] >= 60 else "MEDIUM" if row['risk_score'] >= 30 else "LOW",
            "anomaly_count": int(_df[_df['src_user'] == row['src_user']]['is_anomaly'].sum()),
            "last_seen": _df[_df['src_user'] == row['src_user']]['date'].max().isoformat()
        })
    # Recent trend (last 7 days by date)
    daily = _df.groupby('date').agg(
        total_users=('src_user', 'nunique'),
        anomalies=('is_anomaly', 'sum'),
        avg_risk_score=('risk_score', 'mean')
    ).reset_index()
    daily = daily.sort_values('date', ascending=False)
    # Take last 7 days
    recent_daily = daily.head(7)
    recent_trend = []
    for _, row in recent_daily.iterrows():
        recent_trend.append({
            "date": row['date'].isoformat(),
            "total_users": int(row['total_users']),
            "anomalies": int(row['anomalies']),
            "avg_risk_score": float(row['avg_risk_score'])
        })
    # System status
    system_status = {
        "status": "operational",
        "data_freshness": _df['date'].max().isoformat(),
        "model_version": "isolation_forest_test",
        "processing_lag_minutes": 0,
        "queue_size": 0
    }

    return DashboardSummary(
        total_users_monitored=total_users_monitored,
        total_user_days_analyzed=total_user_days_analyzed,
        anomalies_detected_today=today_anomalies,
        high_risk_users=high_risk_users,
        medium_risk_users=medium_risk_users,
        low_risk_users=low_risk_users,
        risk_distribution=risk_distribution,
        top_anomalous_users=top_anomalous_users,
        recent_trend=recent_trend,
        system_status=system_status
    )


@router.get("/chart/anomaly-trend", response_model=ChartData)
async def get_anomaly_trend_chart(
    days: int = Query(30, ge=7, le=90, description="Number of days for trend")
):
    """
    Get anomaly trend chart data.
    """
    try:
        _df = _get_df()
    except FileNotFoundError as e:
        raise HTTPException(status_code=503, detail=f"Data artifacts not found: {e}")

    # Group by date
    daily = _df.groupby('date').agg(
        total_users=('src_user', 'nunique'),
        anomalies=('is_anomaly', 'sum'),
        avg_risk_score=('risk_score', 'mean')
    ).reset_index()
    daily = daily.sort_values('date')
    # Take last 'days' days
    if len(daily) > days:
        daily = daily.tail(days)
    # Build chart data
    dates = [d.isoformat() for d in daily['date']]
    anomaly_counts = [int(a) for a in daily['anomalies']]

    # Per-day rows consumed by the React AnomalyTrendChart / Dashboard:
    # anomaly counts split by risk level + the day's top critical anomalies.
    anomalous = _df[(_df['is_anomaly'] == 1) & (_df['date'].isin(daily['date']))].copy()
    anomalous['_level'] = anomalous['risk_score'].apply(_risk_level)
    rows = []
    for d, total in zip(daily['date'], anomaly_counts):
        day_df = anomalous[anomalous['date'] == d]
        level_counts = day_df['_level'].value_counts()
        crit = day_df[day_df['_level'] == "CRITICAL"].nlargest(5, 'risk_score')
        rows.append({
            "date": d.isoformat(),
            "total_anomalies": total,
            "low_count": int(level_counts.get("LOW", 0)),
            "medium_count": int(level_counts.get("MEDIUM", 0)),
            "high_count": int(level_counts.get("HIGH", 0)),
            "critical_count": int(level_counts.get("CRITICAL", 0)),
            "critical_anomalies": [
                {
                    "user_id": r['src_user'],
                    "risk_score": float(r['risk_score']),
                    "explanation": f"Flagged as anomalous by the model (risk score {float(r['risk_score']):.1f}/100)",
                }
                for _, r in crit.iterrows()
            ],
        })

    return ChartData(
        chart_type="line",
        title="Daily Anomaly Count Trend",
        data={
            "rows": rows,
            "labels": dates,
            "datasets": [{
                "label": "Anomalies Detected",
                "data": anomaly_counts,
                "borderColor": "rgb(255, 99, 132)",
                "backgroundColor": "rgba(255, 99, 132, 0.5)",
                "tension": 0.1
            }]
        },
        last_updated=pd.Timestamp.now().isoformat()
    )


@router.get("/chart/risk-distribution", response_model=ChartData)
async def get_risk_distribution_chart():
    """
    Get risk distribution chart data.
    """
    try:
        _df = _get_df()
    except FileNotFoundError as e:
        raise HTTPException(status_code=503, detail=f"Data artifacts not found: {e}")

    # Per-user average risk score
    user_avg_risk = _df.groupby('src_user')['risk_score'].mean()
    user_risk_level = user_avg_risk.apply(lambda s: "CRITICAL" if s >= 80 else "HIGH" if s >= 60 else "MEDIUM" if s >= 30 else "LOW")
    counts = {
        "LOW": int((user_risk_level == "LOW").sum()),
        "MEDIUM": int((user_risk_level == "MEDIUM").sum()),
        "HIGH": int((user_risk_level == "HIGH").sum()),
        "CRITICAL": int((user_risk_level == "CRITICAL").sum())
    }
    return ChartData(
        chart_type="doughnut",
        title="Current Risk Level Distribution",
        data={
            "counts": counts,
            "labels": ["LOW", "MEDIUM", "HIGH", "CRITICAL"],
            "datasets": [{
                "data": [counts["LOW"], counts["MEDIUM"], counts["HIGH"], counts["CRITICAL"]],
                "backgroundColor": [
                    "rgba(75, 192, 75, 0.6)",
                    "rgba(255, 205, 86, 0.6)",
                    "rgba(255, 99, 132, 0.6)",
                    "rgba(255, 0, 0, 0.6)"
                ],
                "borderWidth": 2
            }]
        },
        last_updated=pd.Timestamp.now().isoformat()
    )


@router.get("/chart/user-activity/{user_id}", response_model=ChartData)
async def get_user_activity_chart(
    user_id: str = Path(..., description="User identifier"),
    days: int = Query(30, ge=7, le=90, description="Number of days to show")
):
    """
    Get activity chart for a specific user.
    """
    try:
        _df = _get_df()
    except FileNotFoundError as e:
        raise HTTPException(status_code=503, detail=f"Data artifacts not found: {e}")

    # Filter for the user
    user_df = _df[_df['src_user'] == user_id].copy()
    if user_df.empty:
        raise HTTPException(status_code=404, detail=f"User {user_id} not found")
    # Sort by date
    user_df = user_df.sort_values('date')
    # Take last 'days' days
    if len(user_df) > days:
        user_df = user_df.tail(days)
    # Build chart data
    dates = [d.isoformat() for d in user_df['date']]
    auth_counts = [int(a) for a in user_df['auth_count']]
    risk_scores = [float(r) for r in user_df['risk_score']]
    return ChartData(
        chart_type="line",
        title=f"Activity and Risk Score for User {user_id}",
        data={
            "labels": dates,
            "datasets": [
                {
                    "label": "Authentication Count",
                    "data": auth_counts,
                    "borderColor": "rgb(54, 162, 235)",
                    "backgroundColor": "rgba(54, 162, 235, 0.5)",
                    "yAxisID": "y1"
                },
                {
                    "label": "Risk Score",
                    "data": risk_scores,
                    "borderColor": "rgb(255, 99, 132)",
                    "backgroundColor": "rgba(255, 99, 132, 0.5)",
                    "yAxisID": "y2",
                    "borderDash": [5, 5]
                }
            ]
        },
        last_updated=pd.Timestamp.now().isoformat()
    )


@router.get("/heatmap/user-activity")
async def get_user_activity_heatmap(
    limit: int = Query(20, ge=5, le=50, description="Number of top users to show"),
    days: int = Query(7, ge=1, le=90, description="Number of days for heatmap")
):
    """
    Get user activity heatmap data.
    """
    try:
        _df = _get_df()
    except FileNotFoundError as e:
        raise HTTPException(status_code=503, detail=f"Data artifacts not found: {e}")

    # Get top users by total auth count
    user_totals = _df.groupby('src_user')['auth_count'].sum().nlargest(limit)
    top_users = user_totals.index.tolist()
    # Get date range
    max_date = _df['date'].max()
    min_date = max_date - timedelta(days=days)
    date_range = pd.date_range(start=min_date, end=max_date, freq='D')
    date_strings = [d.strftime("%Y-%m-%d") for d in date_range]
    # Build matrix
    matrix = []
    for user in top_users:
        user_df = _df[_df['src_user'] == user]
        # For each date in date_range, get auth_count (0 if missing)
        row = []
        for d in date_range:
            match = user_df[user_df['date'] == d.date()]
            if match.empty:
                row.append(0)
            else:
                row.append(int(match['auth_count'].iloc[0]))
        matrix.append(row)
    # Population-level daily rows for the React calendar heatmap
    # (metrics: auth_count / risk_score / anomaly).
    in_range = _df[(_df['date'] >= date_range[0].date()) & (_df['date'] <= max_date)]
    by_day = in_range.groupby('date').agg(
        auth_count=('auth_count', 'sum'),
        risk_score=('risk_score', 'mean'),
        anomaly=('is_anomaly', 'sum'),
    )
    daily_rows = []
    for d in date_range:
        if d.date() in by_day.index:
            r = by_day.loc[d.date()]
            daily_rows.append({
                "date": d.strftime("%Y-%m-%d"),
                "auth_count": int(r['auth_count']),
                "risk_score": round(float(r['risk_score']), 2),
                "anomaly": int(r['anomaly']),
            })
        else:
            daily_rows.append({"date": d.strftime("%Y-%m-%d"), "auth_count": 0, "risk_score": 0.0, "anomaly": 0})

    return {
        "chart_type": "heatmap",
        "title": f"User Activity Heatmap (Last {days} Days)",
        "data": {
            "users": top_users,
            "dates": date_strings,
            "activity_matrix": matrix,
            "daily": daily_rows
        },
        "last_updated": pd.Timestamp.now().isoformat()
    }