"""
Shared data loader for API routes.
Provides lazy-loaded, cached access to artifact data.
"""
import pandas as pd
import os
import logging
import re
from typing import Optional
from functools import lru_cache

logger = logging.getLogger(__name__)


def is_human_user(username: str) -> bool:
    """
    Determine if a username represents a human user (vs computer/service account).

    Filtering rules for LANL dataset:
    - Exclude accounts with $ before @ (e.g., C100$@DOM1) - computer accounts
    - Exclude ANONYMOUS LOGON@* - anonymous logons
    - Exclude accounts ending with @? (e.g., U86@?, U1825@?) - anonymous logons
    - Exclude accounts ending with @C#### (e.g., U33@C1700, LOCAL SERVICE@C2493) - computer accounts
    - Exclude service accounts: LOCAL SERVICE@*, NETWORK SERVICE@*, SYSTEM@*
    - Include human users: U##@DOM1, U##@DOM3, etc.

    Args:
        username: The username to check

    Returns:
        True if the user is a human user, False if computer/service/anonymous account
    """
    if not isinstance(username, str):
        return False

    username = username.strip()

    # Rule 1: Exclude computer accounts with $ before @ (e.g., C100$@DOM1)
    if '$' in username.split('@')[0]:
        return False

    # Rule 2: Exclude ANONYMOUS LOGON accounts (by prefix)
    if username.startswith('ANONYMOUS LOGON'):
        return False

    # Rule 3: Exclude anonymous logons by @? pattern (e.g., U86@?, U1825@?)
    if username.endswith('@?'):
        return False

    # Rule 4: Exclude service/system accounts by prefix
    service_prefixes = ('LOCAL SERVICE@', 'NETWORK SERVICE@', 'SYSTEM@')
    if username.startswith(service_prefixes):
        return False

    # Rule 5: Exclude accounts ending with @C followed by digits (computer accounts)
    # Pattern: anything@C#### where #### is digits
    if re.search(r'@C\d+$', username):
        return False

    # All other accounts are considered human users
    return True


def filter_human_users(df: pd.DataFrame, user_col: str = 'src_user') -> pd.DataFrame:
    """
    Filter DataFrame to keep only human user records.

    Args:
        df: DataFrame with a user column
        user_col: Name of the user column (default: 'src_user')

    Returns:
        Filtered DataFrame with only human users
    """
    if df.empty or user_col not in df.columns:
        return df

    mask = df[user_col].apply(is_human_user)
    return df[mask].copy()


from dotenv import load_dotenv

load_dotenv()

# Default artifact path - configurable via DATA_ROOT_PATH environment variable
def _get_default_base_path() -> str:
    """Get artifact base path from DATA_ROOT_PATH env var or local ./data directory."""
    project_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    env_path = os.getenv("DATA_ROOT_PATH")
    if env_path:
        resolved = os.path.abspath(env_path) if os.path.isabs(env_path) else os.path.abspath(os.path.join(project_root, env_path))
        return resolved
    return os.path.join(project_root, "data")

DEFAULT_BASE_PATH = _get_default_base_path()

# Global cache
_data_cache = {
    'features': None,
    'predictions': None,
    'evaluation_metrics': None,
    'explanations': None,
    'base_path': DEFAULT_BASE_PATH
}


def set_base_path(path: str):
    """Set the base path for artifact files."""
    _data_cache['base_path'] = path
    # Clear cache when path changes
    _data_cache['features'] = None
    _data_cache['predictions'] = None
    _data_cache['evaluation_metrics'] = None
    _data_cache['explanations'] = None


def get_base_path() -> str:
    """Get the current base path."""
    return _data_cache['base_path']


def _load_features() -> pd.DataFrame:
    """Load features.parquet with risk_level column."""
    base_path = _data_cache['base_path']
    features_path = os.path.join(base_path, "features.parquet")

    if not os.path.exists(features_path):
        raise FileNotFoundError(f"Features file not found: {features_path}")

    df = pd.read_parquet(features_path)

    # Precompute risk level from risk_score if not present
    if 'risk_level' not in df.columns:
        def risk_level_from_score(score: float) -> str:
            if score >= 80:
                return "CRITICAL"
            elif score >= 60:
                return "HIGH"
            elif score >= 30:
                return "MEDIUM"
            else:
                return "LOW"
        df['risk_level'] = df['risk_score'].apply(risk_level_from_score)

    # Add is_anomaly column (integer 0/1) from anomaly_detected (boolean) for backward compatibility
    if 'is_anomaly' not in df.columns and 'anomaly_detected' in df.columns:
        df['is_anomaly'] = df['anomaly_detected'].astype(int)

    return df


def _load_predictions() -> pd.DataFrame:
    """Load predictions.parquet."""
    base_path = _data_cache['base_path']
    predictions_path = os.path.join(base_path, "predictions.parquet")

    if not os.path.exists(predictions_path):
        raise FileNotFoundError(f"Predictions file not found: {predictions_path}")

    return pd.read_parquet(predictions_path)


def _load_evaluation_metrics() -> dict:
    """Load evaluation_metrics.json."""
    base_path = _data_cache['base_path']
    metrics_path = os.path.join(base_path, "evaluation_metrics.json")

    if not os.path.exists(metrics_path):
        return {}

    import json
    with open(metrics_path, 'r') as f:
        return json.load(f)


def _load_explanations() -> pd.DataFrame:
    """Load explanations.parquet."""
    base_path = _data_cache['base_path']
    explanations_path = os.path.join(base_path, "explanations.parquet")

    if not os.path.exists(explanations_path):
        return pd.DataFrame()

    return pd.read_parquet(explanations_path)


def get_features(force_reload: bool = False) -> pd.DataFrame:
    """Get features DataFrame (lazy loaded, cached)."""
    if _data_cache['features'] is None or force_reload:
        logger.info("Loading features.parquet...")
        _data_cache['features'] = _load_features()
        logger.info(f"Loaded {len(_data_cache['features'])} feature rows")
    return _data_cache['features']


def get_predictions(force_reload: bool = False) -> pd.DataFrame:
    """Get predictions DataFrame (lazy loaded, cached)."""
    if _data_cache['predictions'] is None or force_reload:
        logger.info("Loading predictions.parquet...")
        _data_cache['predictions'] = _load_predictions()
        logger.info(f"Loaded {len(_data_cache['predictions'])} prediction rows")
    return _data_cache['predictions']


def get_evaluation_metrics(force_reload: bool = False) -> dict:
    """Get evaluation metrics (lazy loaded, cached)."""
    if _data_cache['evaluation_metrics'] is None or force_reload:
        logger.info("Loading evaluation_metrics.json...")
        _data_cache['evaluation_metrics'] = _load_evaluation_metrics()
    return _data_cache['evaluation_metrics']


def get_explanations(force_reload: bool = False) -> pd.DataFrame:
    """Get explanations DataFrame (lazy loaded, cached)."""
    if _data_cache['explanations'] is None or force_reload:
        logger.info("Loading explanations.parquet...")
        _data_cache['explanations'] = _load_explanations()
        logger.info(f"Loaded {len(_data_cache['explanations'])} explanation rows")
    return _data_cache['explanations']


def clear_cache():
    """Clear all cached data."""
    _data_cache['features'] = None
    _data_cache['predictions'] = None
    _data_cache['evaluation_metrics'] = None
    _data_cache['explanations'] = None
    logger.info("Data cache cleared")


def verify_artifacts_exist() -> dict:
    """Verify all required artifact files exist."""
    base_path = _data_cache['base_path']
    required_files = {
        'features': 'features.parquet',
        'predictions': 'predictions.parquet',
        'model': 'isolation_forest_model.joblib',
        'scaler': 'feature_scaler.joblib',
        'evaluation_metrics': 'evaluation_metrics.json',
        'explanations': 'explanations.parquet'
    }

    result = {}
    all_exist = True
    for key, filename in required_files.items():
        filepath = os.path.join(base_path, filename)
        exists = os.path.exists(filepath)
        result[key] = {'path': filepath, 'exists': exists}
        if not exists:
            all_exist = False

    result['all_exist'] = all_exist
    return result