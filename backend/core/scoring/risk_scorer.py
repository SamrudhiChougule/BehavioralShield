"""
Risk scoring for BehavioralShield
Combines multiple signals into an investigation-oriented risk score
"""
import numpy as np
import pandas as pd
from typing import Dict, List, Optional, Tuple, Union
import logging
from dataclasses import dataclass
from enum import Enum

logger = logging.getLogger(__name__)

class RiskLevel(Enum):
    """Risk level classifications."""
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"

@dataclass
class RiskSignal:
    """Individual risk signal component."""
    name: str
    value: float  # Normalized 0-1 score
    weight: float  # Weight in final score (0-1)
    description: str
    contribution: float  # Weighted contribution to final score

@dataclass
class RiskScore:
    """Final risk score with breakdown."""
    user_id: str
    date: Union[str, pd.Timestamp]
    raw_score: float  # 0-100
    normalized_score: float  # 0-1
    risk_level: RiskLevel
    signals: List[RiskSignal]
    explanation: str
    timestamp: str

class RiskScorer:
    """
    Computes investigation-oriented risk scores by combining multiple signals.

    Implements the multi-signal risk scoring approach described in the README,
    where different behavioral deviations contribute to a final risk score
    that is designed for investigation rather than automatic accusation.
    """

    def __init__(self,
                 signal_weights: Optional[Dict[str, float]] = None,
                 risk_thresholds: Optional[Dict[str, float]] = None):
        """
        Initialize risk scorer.

        Args:
            signal_weights: Weights for different risk signals (must sum to 1.0)
            risk_thresholds: Thresholds for risk level classification
        """
        # Default signal weights based on README examples
        self.signal_weights = signal_weights or {
            'behavioral_deviation': 0.29,    # ~24 points in example
            'new_destinations': 0.23,        # ~19 points in example
            'off_hours_activity': 0.21,      # ~17 points in example
            'authentication_increase': 0.17, # ~14 points in example
            'failed_attempts': 0.10          # ~8 points in example
        }

        # Normalize weights to sum to 1.0
        weight_sum = sum(self.signal_weights.values())
        if weight_sum > 0:
            self.signal_weights = {k: v/weight_sum for k, v in self.signal_weights.items()}

        # Default risk thresholds (0-100 scale)
        self.risk_thresholds = risk_thresholds or {
            'low': 30.0,
            'medium': 60.0,
            'high': 80.0
            # Above 80 is critical
        }

        logger.info(f"Initialized RiskScorer with weights: {self.signal_weights}")

    def compute_risk_score(self,
                          user_id: str,
                          date: Union[str, pd.Timestamp],
                          behavioral_signals: Dict[str, float],
                          baselines: Optional[Dict] = None) -> RiskScore:
        """
        Compute risk score for a user on a specific date.

        Args:
            user_id: User identifier
            date: Date for scoring
            behavioral_signals: Dictionary of signal names to raw values (0-1 scale)
            baselines: Optional baseline data for contextualization

        Returns:
            RiskScore object with detailed breakdown
        """
        logger.debug(f"Computing risk score for user {user_id} on {date}")

        # Validate and normalize input signals
        normalized_signals = self._normalize_signals(behavioral_signals)

        # Compute weighted contributions
        signals = []
        total_raw_score = 0.0

        for signal_name, signal_value in normalized_signals.items():
            weight = self.signal_weights.get(signal_name, 0.0)
            contribution = signal_value * weight * 100  # Convert to 0-100 scale

            signal = RiskSignal(
                name=signal_name,
                value=signal_value,
                weight=weight,
                description=self._get_signal_description(signal_name),
                contribution=contribution
            )
            signals.append(signal)
            total_raw_score += contribution

        # Ensure score is in 0-100 range
        total_raw_score = max(0.0, min(100.0, total_raw_score))
        normalized_score = total_raw_score / 100.0

        # Determine risk level
        risk_level = self._determine_risk_level(total_raw_score)

        # Generate explanation
        explanation = self._generate_explanation(signals, user_id, date)

        # Create risk score object
        risk_score = RiskScore(
            user_id=user_id,
            date=date,
            raw_score=total_raw_score,
            normalized_score=normalized_score,
            risk_level=risk_level,
            signals=signals,
            explanation=explanation,
            timestamp=pd.Timestamp.now().isoformat()
        )

        logger.info(f"Computed risk score {total_raw_score:.1f} ({risk_level.value}) for user {user_id}")

        return risk_score

    def _normalize_signals(self, signals: Dict[str, float]) -> Dict[str, float]:
        """
        Normalize signals to 0-1 range.

        Args:
            signals: Raw signal values

        Returns:
            Normalized signal values (0-1)
        """
        normalized = {}
        for name, value in signals.items():
            # Clamp to 0-1 range
            normalized[name] = max(0.0, min(1.0, value))
        return normalized

    def _determine_risk_level(self, score: float) -> RiskLevel:
        """
        Determine risk level based on score and thresholds.

        Args:
            score: Raw risk score (0-100)

        Returns:
            RiskLevel enum
        """
        if score >= self.risk_thresholds['high']:
            return RiskLevel.CRITICAL
        elif score >= self.risk_thresholds['medium']:
            return RiskLevel.HIGH
        elif score >= self.risk_thresholds['low']:
            return RiskLevel.MEDIUM
        else:
            return RiskLevel.LOW

    def _get_signal_description(self, signal_name: str) -> str:
        """
        Get human-readable description for a signal.

        Args:
            signal_name: Name of the signal

        Returns:
            Description string
        """
        descriptions = {
            'behavioral_deviation': 'Deviation from personal behavioral baseline',
            'new_destinations': 'Access to new destination systems/users',
            'off_hours_activity': 'Authentication activity outside normal hours',
            'authentication_increase': 'Significant increase in authentication volume',
            'failed_attempts': 'Elevated failed authentication attempts',
            'unusual_timing': 'Authentication at unusual times',
            'novel_behavior': 'Novel behavioral patterns',
            'lateral_movement': 'Potential lateral movement indicators',
            'privilege_escalation': 'Privilege escalation patterns'
        }
        return descriptions.get(signal_name, f'Risk signal: {signal_name}')

    def _generate_explanation(self,
                            signals: List[RiskSignal],
                            user_id: str,
                            date: Union[str, pd.Timestamp]) -> str:
        """
        Generate human-readable explanation for the risk score.

        Args:
            signals: List of risk signals
            user_id: User identifier
            date: Date of assessment

        Returns:
            Explanation string
        """
        # Sort signals by contribution (descending)
        sorted_signals = sorted(signals, key=lambda x: x.contribution, reverse=True)

        # Get top contributing signals
        top_signals = [s for s in sorted_signals if s.contribution > 1.0][:3]  # Top 3 with >1% contribution

        if not top_signals:
            return f"User {user_id} shows minimal risk indicators on {date}."

        # Build explanation
        explanations = []
        for signal in top_signals:
            percentage = signal.contribution
            explanations.append(f"{signal.description} ({percentage:.0f}%)")

        if len(explanations) == 1:
            explanation_text = explanations[0]
        elif len(explanations) == 2:
            explanation_text = f"{explanations[0]} and {explanations[1]}"
        else:
            explanation_text = f"{', '.join(explanations[:-1])}, and {explanations[-1]}"

        return f"User {user_id} flagged due to {explanation_text} on {date}."

    def create_risk_breakdown_chart_data(self, risk_score: RiskScore) -> Dict:
        """
        Create data suitable for visualization charts.

        Args:
            risk_score: RiskScore object

        Returns:
            Dictionary with chart-ready data
        """
        signals = risk_score.signals

        return {
            'user_id': risk_score.user_id,
            'date': str(risk_score.date),
            'total_score': risk_score.raw_score,
            'risk_level': risk_score.risk_level.value,
            'signals': [
                {
                    'name': s.name,
                    'description': s.description,
                    'value': s.value,
                    'weight': s.weight,
                    'contribution': s.contribution
                }
                for s in signals
            ],
            'explanation': risk_score.explanation
        }

    def update_signal_weights(self, new_weights: Dict[str, float]):
        """
        Update signal weights.

        Args:
            new_weights: New weights for signals
        """
        self.signal_weights.update(new_weights)

        # Renormalize
        weight_sum = sum(self.signal_weights.values())
        if weight_sum > 0:
            self.signal_weights = {k: v/weight_sum for k, v in self.signal_weights.items()}

        logger.info(f"Updated signal weights: {self.signal_weights}")

    def update_risk_thresholds(self, new_thresholds: Dict[str, float]):
        """
        Update risk level thresholds.

        Args:
            new_thresholds: New thresholds for risk levels
        """
        self.risk_thresholds.update(new_thresholds)
        logger.info(f"Updated risk thresholds: {self.risk_thresholds}")


# Example usage and factory functions
def create_default_risk_scorer() -> RiskScorer:
    """Create a RiskScorer with default configuration."""
    return RiskScorer()

def compute_user_day_risk(user_id: str,
                         date: Union[str, pd.Timestamp],
                         behavioral_signals: Dict[str, float]) -> RiskScore:
    """
    Convenience function to compute risk for a user-day.

    Args:
        user_id: User identifier
        date: Date for scoring
        behavioral_signals: Dictionary of signal names to values (0-1)

    Returns:
        RiskScore object
    """
    scorer = create_default_risk_scorer()
    return scorer.compute_risk_score(user_id, date, behavioral_signals)