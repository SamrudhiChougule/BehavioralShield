"""
Behavioral baseline computation for BehavioralShield
Implements personal behavioral baselines for individual users
"""
import pandas as pd
import numpy as np
from typing import Dict, List, Optional, Tuple, Union
import logging
from datetime import datetime, timedelta
from collections import defaultdict
import pickle
import os

logger = logging.getLogger(__name__)

class BehavioralBaseline:
    """
    Computes and maintains personal behavioral baselines for users.

    Learns what is normal for each individual user based on historical behavior,
    allowing detection of deviations from personal patterns rather than just
    global averages.
    """

    def __init__(self,
                 baseline_window: int = 30,
                 update_frequency: str = 'daily',
                 min_samples_for_baseline: int = 5):
        """
        Initialize behavioral baseline computer.

        Args:
            baseline_window: Number of days to look back for baseline computation
            update_frequency: How often to update baselines ('daily', 'weekly')
            min_samples_for_baseline: Minimum samples needed to establish baseline
        """
        self.baseline_window = baseline_window
        self.update_frequency = update_frequency
        self.min_samples_for_baseline = min_samples_for_baseline

        # Store baselines per user: {user_id: {feature_name: baseline_dict}}
        self.user_baselines = defaultdict(dict)

        # Store feature statistics for each user
        self.user_feature_history = defaultdict(lambda: defaultdict(list))

        # Last update timestamp
        self.last_update = None

    def update_baseline(self,
                       features_df: pd.DataFrame,
                       user_id_col: str = 'user_id',
                       date_col: str = 'date',
                       feature_cols: Optional[List[str]] = None):
        """
        Update behavioral baselines with new feature data.

        Args:
            features_df: DataFrame containing user-day features
            user_id_col: Column name for user identifier
            date_col: Column name for date
            feature_cols: List of feature columns to compute baselines for
                         (if None, uses all numeric columns except ID/date)
        """
        logger.info(f"Updating behavioral baselines for {len(features_df)} user-day records")

        # Determine feature columns if not provided
        if feature_cols is None:
            feature_cols = [col for col in features_df.columns
                          if col not in [user_id_col, date_col]
                          and pd.api.types.is_numeric_dtype(features_df[col])]

        # Ensure date column is datetime
        features_df[date_col] = pd.to_datetime(features_df[date_col])

        # Sort by date for proper windowing
        features_df = features_df.sort_values([user_id_col, date_col])

        # Process each user
        for user_id in features_df[user_id_col].unique():
            user_data = features_df[features_df[user_id_col] == user_id].copy()

            if len(user_data) < self.min_samples_for_baseline:
                logger.warning(f"Insufficient data for user {user_id}: {len(user_data)} samples")
                continue

            # Update feature history for this user
            for feature in feature_cols:
                # Get recent values within baseline window
                cutoff_date = user_data[date_col].max() - timedelta(days=self.baseline_window)
                recent_data = user_data[user_data[date_col] >= cutoff_date]

                if len(recent_data) >= self.min_samples_for_baseline:
                    feature_values = recent_data[feature].dropna().values

                    if len(feature_values) > 0:
                        # Store feature history
                        self.user_feature_history[user_id][feature].extend(feature_values.tolist())

                        # Keep only recent history (sliding window)
                        max_history = self.baseline_window * 2  # Keep extra for smoothing
                        if len(self.user_feature_history[user_id][feature]) > max_history:
                            self.user_feature_history[user_id][feature] = \
                                self.user_feature_history[user_id][feature][-max_history:]

                        # Compute baseline statistics
                        baseline_stats = self._compute_baseline_statistics(
                            self.user_feature_history[user_id][feature]
                        )

                        # Store baseline for user and feature
                        if user_id not in self.user_baselines:
                            self.user_baselines[user_id] = {}
                        self.user_baselines[user_id][feature] = baseline_stats

        self.last_update = datetime.now()
        logger.info(f"Updated baselines for {len(self.user_baselines)} users")

    def _compute_baseline_statistics(self, values: np.ndarray) -> Dict:
        """
        Compute baseline statistics for a feature.

        Args:
            values: Array of historical feature values

        Returns:
            Dictionary containing baseline statistics
        """
        if len(values) == 0:
            return {
                'mean': 0.0,
                'std': 0.0,
                'median': 0.0,
                'q25': 0.0,
                'q75': 0.0,
                'min': 0.0,
                'max': 0.0,
                'count': 0
            }

        return {
            'mean': float(np.mean(values)),
            'std': float(np.std(values)),
            'median': float(np.median(values)),
            'q25': float(np.percentile(values, 25)),
            'q75': float(np.percentile(values, 75)),
            'min': float(np.min(values)),
            'max': float(np.max(values)),
            'count': len(values)
        }

    def get_baseline(self, user_id: str, feature_name: str) -> Optional[Dict]:
        """
        Get baseline statistics for a user and feature.

        Args:
            user_id: User identifier
            feature_name: Feature name

        Returns:
            Dictionary with baseline statistics or None if not available
        """
        if user_id in self.user_baselines and feature_name in self.user_baselines[user_id]:
            return self.user_baselines[user_id][feature_name].copy()
        return None

    def compute_deviation(self,
                         user_id: str,
                         feature_name: str,
                         current_value: float) -> Optional[Dict]:
        """
        Compute deviation of current value from user's baseline.

        Args:
            user_id: User identifier
            feature_name: Feature name
            current_value: Current feature value

        Returns:
            Dictionary with deviation metrics or None if baseline not available
        """
        baseline = self.get_baseline(user_id, feature_name)
        if baseline is None:
            return None

        # Avoid division by zero
        std = baseline['std'] if baseline['std'] > 0 else 1.0

        deviation = current_value - baseline['mean']
        z_score = deviation / std

        # Compute percentile based on historical distribution (approximate)
        # Using the assumption of normal distribution for simplicity
        from scipy import stats
        try:
            percentile = stats.norm.cdf(z_score) * 100
        except:
            # Fallback if scipy not available
            if deviation > 0:
                percentile = min(50 + abs(deviation) / (abs(deviation) + std) * 50, 99.9)
            else:
                percentile = max(50 - abs(deviation) / (abs(deviation) + std) * 50, 0.1)

        return {
            'baseline_mean': baseline['mean'],
            'baseline_std': baseline['std'],
            'current_value': current_value,
            'absolute_deviation': deviation,
            'relative_deviation': deviation / baseline['mean'] if baseline['mean'] != 0 else float('inf'),
            'z_score': z_score,
            'percentile': percentile,
            'is_anomalous': abs(z_score) > 2.0  # Simple threshold, configurable
        }

    def get_user_baseline_summary(self, user_id: str) -> Optional[Dict]:
        """
        Get baseline summary for a user across all features.

        Args:
            user_id: User identifier

        """
        if user_id not in self.user_baselines:
            return None

        return {
            'user_id': user_id,
            'feature_baselines': self.user_baselines[user_id].copy(),
            'last_updated': self.last_update.isoformat() if self.last_update else None
        }

    def save_baselines(self, filepath: str):
        """
        Save baselines to disk.

        Args:
            filepath: Path to save the baselines
        """
        baseline_data = {
            'user_baselines': dict(self.user_baselines),
            'user_feature_history': dict(self.user_feature_history),
            'last_update': self.last_update.isoformat() if self.last_update else None,
            'config': {
                'baseline_window': self.baseline_window,
                'update_frequency': self.update_frequency,
                'min_samples_for_baseline': self.min_samples_for_baseline
            }
        }

        # Create directory if it doesn't exist
        os.makedirs(os.path.dirname(filepath), exist_ok=True)

        with open(filepath, 'wb') as f:
            pickle.dump(baseline_data, f)

        logger.info(f"Saved baselines to {filepath}")

    def load_baselines(self, filepath: str):
        """
        Load baselines from disk.

        Args:
            filepath: Path to load the baselines from
        """
        if not os.path.exists(filepath):
            logger.warning(f"Baseline file not found: {filepath}")
            return

        with open(filepath, 'rb') as f:
            baseline_data = pickle.load(f)

        self.user_baselines = defaultdict(dict, baseline_data.get('user_baselines', {}))
        self.user_feature_history = defaultdict(list, baseline_data.get('user_feature_history', {}))

        last_update_str = baseline_data.get('last_update')
        if last_update_str:
            self.last_update = datetime.fromisoformat(last_update_str)

        config = baseline_data.get('config', {})
        self.baseline_window = config.get('baseline_window', self.baseline_window)
        self.update_frequency = config.get('update_frequency', self.update_frequency)
        self.min_samples_for_baseline = config.get('min_samples_for_baseline', self.min_samples_for_baseline)

        logger.info(f"Loaded baselines from {filepath}")

    def is_baseline_available(self, user_id: str, feature_name: str) -> bool:
        """
        Check if baseline is available for a user and feature.

        Args:
            user_id: User identifier
            feature_name: Feature name

        Returns:
            True if baseline is available, False otherwise
        """
        return (user_id in self.user_baselines and
                feature_name in self.user_baselines[user_id])

    def get_users_with_baselines(self) -> List[str]:
        """
        Get list of users for which baselines are available.

        Returns:
            List of user IDs
        """
        return list(self.user_baselines.keys())