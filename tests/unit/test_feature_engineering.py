"""
Unit tests for feature engineering module
"""
import pytest
import pandas as pd
import numpy as np
from backend.core.feature_engineering.user_day_features import UserDayFeatureEngineer

def test_user_day_feature_engineer_init():
    """Test initialization of UserDayFeatureEngineer."""
    engineer = UserDayFeatureEngineer()
    assert engineer is not None
    assert engineer.feature_config is not None

def test_engineer_features_basic():
    """Test basic feature engineering functionality."""
    # Create sample authentication data
    auth_data = pd.DataFrame({
        'time': [
            '2026-09-24 09:00:00',
            '2026-09-24 09:05:00',
            '2026-09-24 09:10:00',
            '2026-09-24 10:00:00',
            '2026-09-25 09:00:00'
        ],
        'srcuser': ['U123', 'U123', 'U123', 'U456', 'U123'],
        'dstuser': ['U456', 'U789', 'U123', 'U123', 'U789'],
        'src comp': ['WORKSTATION1', 'WORKSTATION1', 'WORKSTATION1', 'WORKSTATION2', 'WORKSTATION1'],
        'dst comp': ['SERVER001', 'DBSERVER01', 'WORKSTATION1', 'WORKSTATION1', 'DBSERVER01'],
        'type': ['Kerberos', 'Kerberos', 'NTLM', 'Kerberos', 'Kerberos'],
        'logon type': ['Network', 'Network', 'Network', 'Network', 'Network'],
        'authentication orientation': ['Remote', 'Remote', 'Remote', 'Remote', 'Remote'],
        'success/failure?': ['Success', 'Success', 'Failure', 'Success', 'Success']
    })

    engineer = UserDayFeatureEngineer()
    features_df = engineer.engineer_features(auth_data)

    # Check that we have user-day level features
    assert len(features_df) == 3  # Three user-day combinations: (U123, 2026-09-24), (U123, 2026-09-25), (U456, 2026-09-24)
    user_col = 'srcuser' if 'srcuser' in features_df.columns else 'src_user' if 'src_user' in features_df.columns else 'user_id'
    assert user_col in features_df.columns
    assert 'date' in features_df.columns

    # Check that basic features were engineered
    expected_features = [
        'auth_count', 'successful_auth_count', 'failed_auth_count',
        'success_ratio', 'failure_ratio', 'unique_source_computers',
        'unique_destination_computers', 'unique_destination_users',
        'first_activity_hour', 'last_activity_hour', 'off_hours_count',
        'off_hours_ratio', 'weekend_activity_count', 'weekend_activity_indicator',
        'auth_frequency'
    ]

    for feature in expected_features:
        assert feature in features_df.columns, f"Missing feature: {feature}"

    # Check specific values for U123 on 2026-09-24
    u123_day1 = features_df[
        (features_df[user_col] == 'U123') &
        (features_df['date'].astype(str).str.startswith('2026-09-24'))
    ]

    assert len(u123_day1) == 1
    assert u123_day1['auth_count'].iloc[0] == 3  # Three auth events
    assert u123_day1['successful_auth_count'].iloc[0] == 2  # Two successes
    assert u123_day1['failed_auth_count'].iloc[0] == 1  # One failure
    assert abs(u123_day1['success_ratio'].iloc[0] - 2/3) < 0.001  # Success ratio

def test_get_feature_names():
    """Test getting feature names after engineering."""
    engineer = UserDayFeatureEngineer()

    # Create minimal data
    auth_data = pd.DataFrame({
        'time': ['2026-09-24 09:00:00'],
        'srcuser': ['U123'],
        'dstuser': ['U456'],
        'src comp': ['WS1'],
        'dst comp': ['DS1'],
        'type': ['Kerberos'],
        'logon type': ['Network'],
        'authentication orientation': ['Remote'],
        'success/failure?': ['Success']
    })

    engineer.engineer_features(auth_data)
    feature_names = engineer.get_feature_names()

    assert isinstance(feature_names, list)
    assert len(feature_names) > 0
    assert 'auth_count' in feature_names

if __name__ == "__main__":
    pytest.main([__file__])