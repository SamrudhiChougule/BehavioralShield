"""
Model management API routes for BehavioralShield
"""
from fastapi import APIRouter, HTTPException, Query, Path
from typing import List, Optional, Dict, Any
from pydantic import BaseModel
from datetime import datetime
import os
import json

from backend.api.data_loader import get_features, get_evaluation_metrics, verify_artifacts_exist, filter_human_users, get_base_path

router = APIRouter()

# Paths to the trained model and scaler
def _get_model_paths():
    base = get_base_path()
    return (
        base,
        os.path.join(base, "isolation_forest_model.joblib"),
        os.path.join(base, "feature_scaler.joblib")
    )

BASE_PATH, MODEL_PATH, SCALER_PATH = _get_model_paths()

# Pydantic models
class ModelInfo(BaseModel):
    model_id: str
    model_type: str
    is_trained: bool
    training_stats: Dict[str, Any]
    hyperparameters: Dict[str, Any]
    feature_count: int
    created_at: str
    file_path: str

class ModelListResponse(BaseModel):
    models: List[ModelInfo]
    total_count: int

class ModelMetrics(BaseModel):
    model_id: str
    training_samples: int
    anomalies_detected: int
    anomaly_percentage: float
    training_time_seconds: float
    feature_count: int
    precision: Optional[float] = None
    recall: Optional[float] = None
    f1_score: Optional[float] = None


def _get_model_info() -> ModelInfo:
    """Get model information from artifacts."""
    base, model_path, _ = _get_model_paths()
    if not os.path.exists(model_path):
        raise HTTPException(
            status_code=503,
            detail=(
                f"Trained model artifact not found at '{model_path}'. "
                "Set DATA_ROOT_PATH in .env or run scripts/run_pipeline.py to train the model."
            ),
        )

    eval_metrics = get_evaluation_metrics()
    try:
        stat = os.stat(model_path)
        created_at = datetime.fromtimestamp(stat.st_mtime).isoformat()
    except Exception:
        created_at = datetime.now().isoformat()
    model_id = os.path.basename(model_path)
    is_trained = True

    try:
        _df = filter_human_users(get_features())
        feature_cols = [c for c in _df.columns if c not in ['src_user', 'date', 'anomaly_score', 'risk_score', 'risk_level', 'is_anomaly', 'anomaly_detected']]
        feature_count = len(feature_cols)
        default_samples = int(len(_df))
        default_anomalies = int(_df['is_anomaly'].sum()) if 'is_anomaly' in _df.columns else 0
        default_pct = round(default_anomalies / default_samples * 100, 2) if default_samples > 0 else 0.0
    except FileNotFoundError as e:
        raise HTTPException(status_code=503, detail=f"Features artifact not found in '{base}': {e}")

    metrics_block = eval_metrics.get("metrics", eval_metrics)
    training_samples = metrics_block.get("training_samples", eval_metrics.get("user_days_generated", default_samples))
    anomalies_detected = metrics_block.get("anomalies_detected", default_anomalies)
    anomaly_percentage = metrics_block.get("anomaly_percentage", default_pct)
    training_time = metrics_block.get("training_time_seconds", eval_metrics.get("processing_time_seconds", 0.0))

    hyperparameters = {
        "contamination": float(os.getenv("ISOLATION_FOREST_CONTAMINATION", 0.1)),
        "n_estimators": int(os.getenv("ISOLATION_FOREST_N_ESTIMATORS", 100)),
        "random_seed": int(os.getenv("RANDOM_SEED", 42))
    }

    return ModelInfo(
        model_id=model_id,
        model_type="IsolationForest",
        is_trained=is_trained,
        training_stats={
            "training_samples": training_samples,
            "anomalies_detected": anomalies_detected,
            "anomaly_percentage": anomaly_percentage,
            "training_time_seconds": training_time
        },
        hyperparameters=hyperparameters,
        feature_count=feature_count,
        created_at=created_at,
        file_path=model_path
    )


@router.get("/", response_model=ModelListResponse)
async def list_models(
    model_type: Optional[str] = Query(None, description="Filter by model type"),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0)
):
    """
    List available trained models.
    """
    model_info = _get_model_info()

    # Filter by model type if specified
    models = [model_info]
    if model_type:
        models = [m for m in models if m.model_type == model_type]

    # Apply pagination
    total_count = len(models)
    paginated_models = models[offset:offset + limit]

    return ModelListResponse(
        models=paginated_models,
        total_count=total_count
    )


@router.get("/{model_id}", response_model=ModelInfo)
async def get_model(
    model_id: str = Path(..., description="Model identifier")
):
    """
    Get details for a specific model.
    """
    model_info = _get_model_info()

    if model_id != model_info.model_id and model_id not in ('current', 'isolation_forest_model.joblib', 'isolation_forest_demo'):
        raise HTTPException(status_code=404, detail=f"Model {model_id} not found")

    return model_info


@router.get("/{model_id}/metrics", response_model=ModelMetrics)
async def get_model_metrics(
    model_id: str = Path(..., description="Model identifier")
):
    """
    Get performance metrics for a specific model.
    """
    model_info = _get_model_info()

    if model_id != model_info.model_id and model_id not in ('current', 'isolation_forest_model.joblib', 'isolation_forest_demo'):
        raise HTTPException(status_code=404, detail=f"Model {model_id} not found")

    eval_metrics = get_evaluation_metrics()
    metrics_block = eval_metrics.get("metrics", eval_metrics)

    metrics = ModelMetrics(
        model_id=model_id,
        training_samples=model_info.training_stats["training_samples"],
        anomalies_detected=model_info.training_stats["anomalies_detected"],
        anomaly_percentage=model_info.training_stats["anomaly_percentage"],
        training_time_seconds=model_info.training_stats["training_time_seconds"],
        feature_count=model_info.feature_count,
        precision=metrics_block.get("precision"),
        recall=metrics_block.get("recall"),
        f1_score=metrics_block.get("f1_score")
    )
    return metrics


@router.post("/train")
async def train_model(
    contamination: float = Query(0.1, ge=0.01, le=0.5, description="Expected proportion of outliers"),
    n_estimators: int = Query(100, ge=10, le=1000, description="Number of estimators"),
    random_seed: int = Query(42, description="Random seed for reproducibility"),
    data_limit: Optional[int] = Query(None, ge=1000, description="Limit training data size (for testing)")
):
    """
    Trigger model training with specified parameters.
    """
    # Training is disabled in this version
    return {
        "message": "Model training is disabled in this version. Use the pre-trained model.",
        "model_id": os.path.basename(MODEL_PATH),
        "parameters": {
            "contamination": contamination,
            "n_estimators": n_estimators,
            "random_seed": random_seed,
            "data_limit": data_limit
        },
        "status": "training_disabled"
    }


@router.get("/status/current")
async def get_current_model_status():
    """
    Get status of the currently loaded model.
    """
    if not os.path.exists(MODEL_PATH):
        raise HTTPException(status_code=404, detail="No model found")

    model_info = _get_model_info()

    # Get prediction count from predictions (filtered to human users)
    try:
        _df = filter_human_users(get_features())
        predictions_today = int(_df['is_anomaly'].sum())
    except Exception:
        predictions_today = 0

    return {
        "is_loaded": True,
        "model_id": model_info.model_id,
        "model_type": model_info.model_type,
        "is_trained": model_info.is_trained,
        "feature_count": model_info.feature_count,
        "loaded_at": model_info.created_at,
        "last_prediction": datetime.now().isoformat(),
        "predictions_today": predictions_today
    }