"""
Health check API routes for BehavioralShield
"""
from fastapi import APIRouter, HTTPException
import pandas as pd

from backend.api.data_loader import get_base_path, verify_artifacts_exist

router = APIRouter()

@router.get("/")
async def root():
    """Root endpoint"""
    return {
        "message": "BehavioralShield API",
        "version": "0.1.0",
        "status": "running",
        "timestamp": pd.Timestamp.now().isoformat()
    }

@router.get("/health")
async def health_check():
    """Health check endpoint - verify backend and artifact availability"""
    base_path = get_base_path()
    verification = verify_artifacts_exist()
    missing = [
        info["path"]
        for key, info in verification.items()
        if key != "all_exist" and not info["exists"]
    ]

    if missing:
        raise HTTPException(
            status_code=503,
            detail=(
                f"Required data/model artifacts missing in '{base_path}': {missing}. "
                "Set DATA_ROOT_PATH in .env or run scripts/run_pipeline.py to generate artifacts."
            ),
        )

    return {
        "status": "healthy",
        "service": "BehavioralShield",
        "version": "0.1.0",
        "artifacts_available": True,
        "artifact_path": base_path,
        "timestamp": pd.Timestamp.now().isoformat()
    }

@router.get("/info")
async def get_info():
    """Get service information"""
    return {
        "service": "BehavioralShield",
        "description": "Explainable Temporal UEBA for Insider-Threat Detection",
        "version": "0.1.0",
        "endpoints": {
            "health": "/api/health",
            "info": "/api/info",
            "users": "/api/users",
            "anomalies": "/api/anomalies",
            "explanations": "/api/explanations",
            "models": "/api/models",
            "dashboard": "/api/dashboard"
        }
    }