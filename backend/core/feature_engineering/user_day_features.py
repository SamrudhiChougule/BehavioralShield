"""
Feature engineering for BehavioralShield
Handles creation of user-day behavioral profiles from raw LANL data
"""
import pandas as pd
import numpy as np
from typing import Dict, List, Optional, Tuple
import logging
from datetime import datetime, timedelta

logger = logging.getLogger(__name__)

class UserDayFeatureEngineer:
    """
    Engineers user-day behavioral features from authentication logs.

    Transforms raw authentication events into user-day behavioral feature vectors
    as specified in the BehavioralShield README.
    """

    def __init__(self,
                 feature_config: Optional[Dict] = None):
        """
        Initialize feature engineer.

        Args:
            feature_config: Configuration for which features to engineer
        """
        self.feature_config = feature_config or self._get_default_feature_config()
        self.feature_names = []

    def _get_default_feature_config(self) -> Dict:
        """Get default feature configuration based on README specifications."""
        return {
            'basic_counts': True,
            'success_rates': True,
            'uniqueness': True,
            'temporal_patterns': True,
            'activity_patterns': True,
            'novelty': True,
            'sequential_patterns': True
        }

    def engineer_features(self,
                         df: pd.DataFrame,
                         user_id_col: str = 'srcuser',
                         timestamp_col: str = 'time') -> pd.DataFrame:
        """
        Engineer user-day behavioral features from authentication logs.

        Args:
            df: DataFrame containing raw authentication logs
            user_id_col: Column name for user identifier
            timestamp_col: Column name for timestamp

        Returns:
            DataFrame with user-day level features
        """
        logger.info("Starting feature engineering for user-day behavioral profiles")

        # Ensure timestamp column is datetime
        df[timestamp_col] = pd.to_datetime(df[timestamp_col])

        # Extract date for user-day grouping
        df['date'] = df[timestamp_col].dt.date

        # Group by user and date
        grouped = df.groupby([user_id_col, 'date'])

        # Initialize list to store feature dictionaries
        feature_records = []

        for (user_id, date), group in grouped:
            features = {
                user_id_col: user_id,
                'date': date,
            }

            # Basic authentication counts
            if self.feature_config.get('basic_counts', True):
                features.update(self._engineer_basic_counts(group))

            # Success/failure rates
            if self.feature_config.get('success_rates', True):
                features.update(self._engineer_success_rates(group))

            # Uniqueness features
            if self.feature_config.get('uniqueness', True):
                features.update(self._engineer_uniqueness_features(group))

            # Temporal patterns
            if self.feature_config.get('temporal_patterns', True):
                features.update(self._engineer_temporal_patterns(group, timestamp_col))

            # Activity patterns
            if self.feature_config.get('activity_patterns', True):
                features.update(self._engineer_activity_patterns(group))

            # Novelty features (would require historical data)
            if self.feature_config.get('novelty', True):
                features.update(self._engineer_novelty_features(group))

            feature_records.append(features)

        # Convert to DataFrame
        features_df = pd.DataFrame(feature_records)

        # Extract feature names (excluding metadata)
        self.feature_names = [col for col in features_df.columns
                            if col not in [user_id_col, 'date']]

        logger.info(f"Engineered {len(self.feature_names)} features for {len(features_df)} user-day profiles")

        return features_df

    def _engineer_basic_counts(self, group: pd.DataFrame) -> Dict:
        """Engineer basic count features."""
        # LANL dataset uses 'success/failure?' or 'success' column with values 'Success'/'Failure'
        success_col = None
        for col in ['success', 'authentication_success', 'auth_outcome', 'success/failure?', 'success_failure']:
            if col in group.columns:
                success_col = col
                break

        if success_col:
            val_str = group[success_col].astype(str)
            successful_auth_count = len(group[val_str.str.startswith(('Succ', 'succ', 'True', 'true', '1'))])
            failed_auth_count = len(group[val_str.str.startswith(('Fail', 'fail', 'False', 'false', '0'))])
        else:
            successful_auth_count = len(group)  # Default: assume all successful if no success column
            failed_auth_count = 0

        return {
            'auth_count': len(group),
            'successful_auth_count': successful_auth_count,
            'failed_auth_count': failed_auth_count,
        }

    def _engineer_success_rates(self, group: pd.DataFrame) -> Dict:
        """Engineer success rate features."""
        total = len(group)
        if total == 0:
            return {
                'success_ratio': 0.0,
                'failure_ratio': 0.0,
            }

        # Find success column (LANL uses 'success' or 'success/failure?')
        success_col = None
        for col in ['success', 'authentication_success', 'auth_outcome', 'success/failure?', 'success_failure']:
            if col in group.columns:
                success_col = col
                break

        if success_col:
            val_str = group[success_col].astype(str)
            success_count = len(group[val_str.str.startswith(('Succ', 'succ', 'True', 'true', '1'))])
            failure_count = len(group[val_str.str.startswith(('Fail', 'fail', 'False', 'false', '0'))])
        else:
            success_count = total  # Default: assume all successful
            failure_count = 0

        return {
            'success_ratio': success_count / total if total > 0 else 0.0,
            'failure_ratio': failure_count / total if total > 0 else 0.0,
        }

    def _engineer_uniqueness_features(self, group: pd.DataFrame) -> Dict:
        """Engineer uniqueness features."""
        features = {}

        # Unique source computers (LANL uses 'src_computer')
        src_comp_col = None
        for col in ['src_computer', 'src_comp', 'source_computer', 'source computer']:
            if col in group.columns:
                src_comp_col = col
                break
        features['unique_source_computers'] = group[src_comp_col].nunique() if src_comp_col else 0

        # Unique destination computers (LANL uses 'dst_computer')
        dst_comp_col = None
        for col in ['dst_computer', 'dst_comp', 'destination_computer', 'destination computer']:
            if col in group.columns:
                dst_comp_col = col
                break
        features['unique_destination_computers'] = group[dst_comp_col].nunique() if dst_comp_col else 0

        # Unique destination users (LANL uses 'dst_user')
        dst_user_col = None
        for col in ['dst_user', 'dstuser', 'destination_user', 'destination user']:
            if col in group.columns:
                dst_user_col = col
                break
        features['unique_destination_users'] = group[dst_user_col].nunique() if dst_user_col else 0

        return features

    def _engineer_temporal_patterns(self, group: pd.DataFrame, timestamp_col: str) -> Dict:
        """Engineer temporal pattern features."""
        features = {}

        if timestamp_col in group.columns:
            hours = group[timestamp_col].dt.hour

            # First and last activity hour
            features['first_activity_hour'] = hours.min() if len(hours) > 0 else -1
            features['last_activity_hour'] = hours.max() if len(hours) > 0 else -1

            # Off-hours activity (outside 9 AM - 6 PM)
            off_hours = ((hours < 9) | (hours >= 18)).sum()
            features['off_hours_count'] = off_hours
            features['off_hours_ratio'] = off_hours / len(group) if len(group) > 0 else 0.0

            # Weekend activity
            weekend = group[timestamp_col].dt.weekday >= 5  # 5=Saturday, 6=Sunday
            features['weekend_activity_count'] = weekend.sum()
            features['weekend_activity_indicator'] = 1 if weekend.sum() > 0 else 0

            # Activity frequency (events per hour during active period)
            if len(hours) > 1:
                time_span_hours = (hours.max() - hours.min()) + 1  # +1 to avoid zero division
                features['auth_frequency'] = len(group) / max(time_span_hours, 1)
            else:
                features['auth_frequency'] = len(group)
        else:
            # Default values if timestamp column not available
            features.update({
                'first_activity_hour': -1,
                'last_activity_hour': -1,
                'off_hours_count': 0,
                'off_hours_ratio': 0.0,
                'weekend_activity_count': 0,
                'weekend_activity_indicator': 0,
                'auth_frequency': 0.0
            })

        return features

    def _engineer_activity_patterns(self, group: pd.DataFrame) -> Dict:
        """Engineer activity pattern features."""
        features = {}

        # Authentication type distribution
        if 'type' in group.columns:
            auth_types = group['type'].value_counts(normalize=True)
            for auth_type, proportion in auth_types.head(5).items():  # Top 5 types
                features[f'authn_type_{auth_type}_ratio'] = proportion

        # Logon type distribution
        if 'logon type' in group.columns:
            logon_types = group['logon type'].value_counts(normalize=True)
            for logon_type, proportion in logon_types.head(5).items():  # Top 5 types
                features[f'logon_type_{logon_type}_ratio'] = proportion

        return features

    def _engineer_novelty_features(self, group: pd.DataFrame) -> Dict:
        """
        Engineer novelty features (new vs. known entities).
        Note: For true novelty detection, this would require historical baselines.
        This implementation provides placeholder features that would be enhanced
        with historical comparison in a production system.
        """
        features = {}

        # These would be calculated against historical baselines in a full implementation
        # For now, we'll compute internal novelty within the day

        if 'dstuser' in group.columns:
            # New destination users within the day (first time seen)
            dst_users = group['dstuser'].tolist()
            new_dst_users = len(set(dst_users))  # Simplified - would need history
            features['new_destination_count'] = new_dst_users
        else:
            features['new_destination_count'] = 0

        if 'dst comp' in group.columns:
            # New destination computers within the day
            dst_comps = group['dst comp'].tolist()
            new_dst_comps = len(set(dst_comps))  # Simplified - would need history
            features['new_destination_computer_count'] = new_dst_comps
        elif 'destination computer' in group.columns:
            dst_comps = group['destination computer'].tolist()
            new_dst_comps = len(set(dst_comps))  # Simplified - would need history
            features['new_destination_computer_count'] = new_dst_comps
        else:
            features['new_destination_computer_count'] = 0

        return features

    def get_feature_names(self) -> List[str]:
        """Get list of engineered feature names."""
        return self.feature_names.copy()

    def fit(self, df: pd.DataFrame, user_id_col: str = 'srcuser', timestamp_col: str = 'time'):
        """
        Fit the feature engineer on historical data (for novelty features requiring baselines).

        Args:
            df: Historical authentication logs
            user_id_col: Column name for user identifier
            timestamp_col: Column name for timestamp
        """
        # In a full implementation, this would compute historical baselines
        # for novelty features like new destinations, new source computers, etc.
        logger.info("Feature engineer fitted on historical data")
        # Placeholder - would compute and store historical baselines here
        pass