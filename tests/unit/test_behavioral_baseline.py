"""
Unit tests for behavioral baseline module
"""
import pytest
import pandas as pd
import numpy as np
from backend.core.behavioral_baseline.behavioral_baseline import BehavioralBaseline

def test_behavioral_baseline_init():
    """Test initialization of BehavioralBaseline."""
    baseline = BehavioralBaseline()
    assert baseline is not None
    assert baseline.baseline_window == 30
    assert baseline.min_samples_for_baseline == 5

def test_baseline_update_and_retrieval():
    """Test updating and retrieving behavioral baselines."""
    baseline = BehavioralBaseline(baseline_window=10, min_samples_for_baseline=2)

    # Create sample user-day features data
    features_data = []
    base_date = pd.Timestamp('2026-09-01')

    # Create 5 days of data for user U123 with increasing auth counts
    for i in range(5):
        features_data.append({
            'user_id': 'U123',
            'date': (base_date + pd.Timedelta(days=i)).date(),
            'auth_count': 10 + i * 2,  # 10, 12, 14, 16, 18
            'success_ratio': 0.9 - i * 0.02,  # Decreasing success ratio
            'off_hours_ratio': 0.1 + i * 0.05  # Increasing off-hours ratio
        })

    features_df = pd.DataFrame(features_data)

    # Update baseline
    baseline.update_baseline(features_df)

    # Check that baseline was created for user U123
    assert 'U123' in baseline.get_users_with_baselines()

    # Check baseline stats for auth_count
    auth_baseline = baseline.get_baseline('U123', 'auth_count')
    assert auth_baseline is not None
    assert auth_baseline['count'] == 5
    assert abs(auth_baseline['mean'] - 14.0) < 0.001  # Mean of 10,12,14,16,18

    # Test deviation computation
    deviation = baseline.compute_deviation('U123', 'auth_count', 20.0)
    assert deviation is not None
    assert deviation['current_value'] == 20.0
    assert deviation['baseline_mean'] == 14.0
    assert deviation['absolute_deviation'] == 6.0

    # Test with value close to baseline
    deviation_close = baseline.compute_deviation('U123', 'auth_count', 14.0)
    assert deviation_close is not None
    assert abs(deviation_close['absolute_deviation']) < 0.001

def test_baseline_insufficient_data():
    """Test behavior with insufficient data for baseline."""
    baseline = BehavioralBaseline(min_samples_for_baseline=5)

    # Create data with fewer samples than required
    features_data = [
        {
            'user_id': 'U123',
            'date': pd.Timestamp('2026-09-01').date(),
            'auth_count': 10,
            'success_ratio': 0.9
        }
    ]

    features_df = pd.DataFrame(features_data)

    # Update baseline - should not create baseline due to insufficient data
    baseline.update_baseline(features_df)

    # Check that no baseline was created
    users_with_baselines = baseline.get_users_with_baselines()
    assert len(users_with_baselines) == 0 or 'U123' not in users_with_baselines

    # Test that deviation returns None for insufficient baseline
    deviation = baseline.compute_deviation('U123', 'auth_count', 15.0)
    assert deviation is None

if __name__ == "__main__":
    pytest.main([__file__])