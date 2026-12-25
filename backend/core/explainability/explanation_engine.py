"""
Explanation engine for BehavioralShield
Generates human-readable explanations for anomalous behavior based on feature deviations
"""
import pandas as pd
import numpy as np
from typing import Dict, List, Optional, Tuple, Any
import logging
from dataclasses import dataclass

logger = logging.getLogger(__name__)

@dataclass
class ExplanationComponent:
    """Component of an explanation."""
    feature_name: str
    current_value: float
    baseline_value: float
    deviation: float
    relative_deviation: float  # percentage
    contribution: float  # to risk score
    explanation_text: str

@dataclass
class UserExplanation:
    """Complete explanation for a user's anomalous behavior."""
    user_id: str
    date: str
    risk_score: float
    risk_level: str
    components: List[ExplanationComponent]
    summary_explanation: str
    detailed_explanation: str
    timestamp: str

class ExplanationEngine:
    """
    Generates human-readable explanations for anomalous user behavior.

    Creates explanations that answer: WHO, WHEN, WHAT changed, HOW different,
    WHY flagged, and WHAT to investigate - as specified in the README.
    """

    def __init__(self):
        """Initialize explanation engine."""
        self.feature_descriptions = self._load_feature_descriptions()
        self.explanation_templates = self._load_explanation_templates()

    def _load_feature_descriptions(self) -> Dict[str, str]:
        """Load human-readable descriptions for features."""
        return {
            # Basic counts
            'auth_count': 'Total authentication count',
            'successful_auth_count': 'Successful authentication count',
            'failed_auth_count': 'Failed authentication count',

            # Success rates
            'success_ratio': 'Authentication success ratio',
            'failure_ratio': 'Authentication failure ratio',

            # Uniqueness
            'unique_source_computers': 'Number of unique source computers',
            'unique_destination_computers': 'Number of unique destination computers',
            'unique_destination_users': 'Number of unique destination users',

            # Temporal patterns
            'first_activity_hour': 'First activity hour of day',
            'last_activity_hour': 'Last activity hour of day',
            'off_hours_count': 'Off-hours authentication count',
            'off_hours_ratio': 'Off-hours authentication ratio',
            'weekend_activity_count': 'Weekend authentication count',
            'weekend_activity_indicator': 'Weekend activity indicator',
            'auth_frequency': 'Authentication frequency (events per hour)',

            # Activity patterns
            'auth_type_ratio': 'Authentication type distribution',
            'logon_type_ratio': 'Logon type distribution',

            # Novelty
            'new_destination_count': 'New destination users accessed',
            'new_destination_computer_count': 'New destination computers accessed',

            # Placeholder for other potential features
            'duration_stats': 'Session duration statistics',
            'resource_access_pattern': 'Resource access pattern',
            'data_volume': 'Data volume transferred'
        }

    def _load_explanation_templates(self) -> Dict[str, str]:
        """Load explanation templates for different types of deviations."""
        return {
            'high_value': "is significantly above the user's normal baseline",
            'low_value': "is significantly below the user's normal baseline",
            'moderate_increase': "is moderately above the user's normal baseline",
            'moderate_decrease': "is moderately below the user's normal baseline",
            'new_activity': "represents new behavior not seen in the user's historical pattern",
            'absent_activity': "represents absence of typically present behavior",
            'temporal_shift': "shows a significant shift in timing patterns",
            'volume_change': "shows a significant change in activity volume"
        }

    def generate_explanation(self,
                          user_id: str,
                          date: str,
                          user_features: Dict[str, float],
                          baselines: Dict[str, Dict],
                          deviations: Dict[str, Dict],
                          risk_score: float = None,
                          risk_level: str = None) -> UserExplanation:
        """
        Generate a complete explanation for a user's behavior.

        Args:
            user_id: User identifier
            date: Date of assessment
            user_features: Current feature values for the user
            baselines: Baseline statistics for each feature {feature: {mean, std, ...}}
            deviations: Pre-computed deviation metrics {feature: {z_score, deviation, ...}}
            risk_score: Optional overall risk score
            risk_level: Optional risk level classification

        Returns:
            UserExplanation object with complete explanation
        """
        logger.info(f"Generating explanation for user {user_id} on {date}")

        # Generate explanation components for each feature with significant deviation
        components = []

        for feature_name, current_value in user_features.items():
            if feature_name in baselines and feature_name in deviations:
                baseline_info = baselines[feature_name]
                deviation_info = deviations[feature_name]

                component = self._create_explanation_component(
                    feature_name=feature_name,
                    current_value=current_value,
                    baseline_info=baseline_info,
                    deviation_info=deviation_info
                )

                if component:  # Only include if there's a meaningful explanation
                    components.append(component)

        # Sort components by absolute deviation (most significant first)
        components.sort(key=lambda x: abs(x.relative_deviation), reverse=True)

        # Generate summary explanation
        summary_explanation = self._generate_summary_explanation(
            user_id, date, components, risk_score, risk_level
        )

        # Generate detailed explanation
        detailed_explanation = self._generate_detailed_explanation(
            user_id, date, components, risk_score, risk_level
        )

        explanation = UserExplanation(
            user_id=user_id,
            date=str(date),
            risk_score=risk_score or 0.0,
            risk_level=risk_level or "UNKNOWN",
            components=components,
            summary_explanation=summary_explanation,
            detailed_explanation=detailed_explanation,
            timestamp=pd.Timestamp.now().isoformat()
        )

        logger.info(f"Generated explanation with {len(components)} components for user {user_id}")

        return explanation

    def _create_explanation_component(self,
                                   feature_name: str,
                                   current_value: float,
                                   baseline_info: Dict,
                                   deviation_info: Dict) -> Optional[ExplanationComponent]:
        """
        Create an explanation component for a single feature.

        Args:
            feature_name: Name of the feature
            current_value: Current value of the feature
            baseline_info: Baseline statistics {mean, std, count, ...}
            deviation_info: Deviation metrics {z_score, deviation, percentile, ...}

        Returns:
            ExplanationComponent or None if deviation is not significant
        """
        # Skip if no meaningful deviation
        z_score = abs(deviation_info.get('z_score', 0))
        if z_score < 0.5:  # Threshold for significance
            return None

        baseline_mean = baseline_info.get('mean', 0.0)
        deviation = deviation_info.get('deviation', 0.0)
        relative_deviation = deviation_info.get('relative_deviation', 0.0)

        # Get human-readable feature name
        feature_desc = self.feature_descriptions.get(feature_name, feature_name.replace('_', ' ').title())

        # Determine deviation type and generate explanation text
        explanation_text = self._generate_feature_explanation(
            feature_name, feature_desc, current_value, baseline_mean,
            deviation, relative_deviation, deviation_info
        )

        # Estimate contribution to risk score (simplified)
        # In practice, this would come from the risk scoring model
        contribution = min(abs(z_score) * 10, 30)  # Cap at 30% contribution

        return ExplanationComponent(
            feature_name=feature_name,
            current_value=current_value,
            baseline_value=baseline_mean,
            deviation=deviation,
            relative_deviation=relative_deviation,
            contribution=contribution,
            explanation_text=explanation_text
        )

    def _generate_feature_explanation(self,
                                   feature_name: str,
                                   feature_desc: str,
                                   current_value: float,
                                   baseline_mean: float,
                                   deviation: float,
                                   relative_deviation: float,
                                   deviation_info: Dict) -> str:
        """
        Generate explanation text for a single feature deviation.

        Args:
            feature_name: Technical feature name
            feature_desc: Human-readable feature description
            current_value: Current value
            baseline_mean: Baseline mean value
            deviation: Absolute deviation (current - baseline)
            relative_deviation: Relative deviation as percentage
            deviation_info: Additional deviation metrics

        Returns:
            Human-readable explanation string
        """
        # Determine deviation magnitude category
        abs_rel_dev = abs(relative_deviation)
        if abs_rel_dev >= 50:
            magnitude = "significantly"
        elif abs_rel_dev >= 20:
            magnitude = "moderately"
        else:
            magnitude = "slightly"

        # Determine direction
        if deviation > 0:
            direction = "above"
        elif deviation < 0:
            direction = "below"
        else:
            direction = "at"

        # Handle special cases
        if 'count' in feature_name.lower() or 'ratio' in feature_name.lower():
            # For counts and ratios, talk about increase/decrease
            if deviation > 0:
                if abs_rel_dev >= 100:
                    return f"{feature_desc} has more than doubled compared to the user's normal baseline"
                else:
                    return f"{feature_desc} is {magnitude} {direction} the user's normal baseline"
            else:
                if abs_rel_dev >= 100:
                    return f"{feature_desc} has dropped to less than half of the user's normal baseline"
                else:
                    return f"{feature_desc} is {magnitude} {direction} the user's normal baseline"

        elif 'hour' in feature_name.lower():
            # For temporal features, talk about timing shifts
            hours_diff = deviation
            if abs(hours_diff) >= 3:
                if hours_diff > 0:
                    return f"User activity starts {int(abs(hours_diff))} hours later than usual"
                else:
                    return f"User activity starts {int(abs(hours_diff))} hours earlier than usual"
            else:
                return f"{feature_desc} shows a temporal shift of {int(abs(hours_diff))} hours"

        elif 'unique' in feature_name.lower():
            # For uniqueness features
            if deviation > 0:
                return f"User accessed {int(abs(deviation))} more unique {feature_desc.lower()} than usual"
            else:
                return f"User accessed {int(abs(deviation))} fewer unique {feature_desc.lower()} than usual"

        else:
            # Generic explanation
            return f"{feature_desc} is {magnitude} {direction} the user's normal baseline ({relative_deviation:+.1f}%)"

    def _generate_summary_explanation(self,
                                   user_id: str,
                                   date: str,
                                   components: List[ExplanationComponent],
                                   risk_score: float = None,
                                   risk_level: str = None) -> str:
        """
        Generate a brief summary explanation.

        Args:
            user_id: User identifier
            date: Date of assessment
            components: List of explanation components
            risk_score: Optional risk score
            risk_level: Optional risk level

        Returns:
            Summary explanation string
        """
        if not components:
            return f"User {user_id} on {date} shows no significant behavioral deviations."

        # Take top 2-3 most significant components
        top_components = components[:3]

        # Build brief explanation
        if len(top_components) == 1:
            comp = top_components[0]
            return f"User {user_id} flagged due to {comp.explanation_text.lower()}."
        elif len(top_components) == 2:
            comp1, comp2 = top_components
            return f"User {user_id} flagged due to {comp1.explanation_text.lower()} and {comp2.explanation_text.lower()}."
        else:
            comps = [c.explanation_text.lower() for c in top_components[:-1]]
            last_comp = top_components[-1].explanation_text.lower()
            return f"User {user_id} flagged due to {', '.join(comps)}, and {last_comp}."

    def _generate_detailed_explanation(self,
                                    user_id: str,
                                    date: str,
                                    components: List[ExplanationComponent],
                                    risk_score: float = None,
                                    risk_level: str = None) -> str:
        """
        Generate a detailed explanation with all components.

        Args:
            user_id: User identifier
            date: Date of assessment
            components: List of explanation components
            risk_score: Optional risk score
            risk_level: Optional risk level

        Returns:
            Detailed explanation string
        """
        if not components:
            return f"No significant behavioral deviations detected for user {user_id} on {date}."

        # Build detailed explanation
        explanation_parts = [
            f"Behavioral Analysis for User {user_id}",
            f"Date: {date}",
            f"Risk Score: {risk_score:.1f}/100 ({risk_level})" if risk_score is not None else "Risk Score: Not available",
            "",
            "Key Behavioral Deviations:"
        ]

        for i, component in enumerate(components, 1):
            explanation_parts.append(
                f"{i}. {component.feature_name}: {component.explanation_text} "
                f"(Current: {component.current_value:.2f}, Baseline: {component.baseline_value:.2f}, "
                f"Deviation: {component.relative_deviation:+.1f}%)"
            )

        explanation_parts.extend([
            "",
            "Investigation Recommendations:",
            "- Review authentication logs for the flagged time period",
            "- Correlate with other security alerts or incidents",
            "- Consider temporal context (weekend, holiday, shift changes)",
            "- Verify if behavior corresponds to legitimate business activities"
        ])

        return "\n".join(explanation_parts)

    def explain_feature_deviation(self,
                               feature_name: str,
                               current_value: float,
                               baseline_mean: float,
                               baseline_std: float) -> str:
        """
        Generate explanation for a single feature deviation (simplified interface).

        Args:
            feature_name: Name of the feature
            current_value: Current value
            baseline_mean: Baseline mean
            baseline_std: Baseline standard deviation

        Returns:
            Explanation string
        """
        if baseline_std == 0:
            z_score = 0
        else:
            z_score = (current_value - baseline_mean) / baseline_std

        deviation_info = {
            'z_score': z_score,
            'deviation': current_value - baseline_mean,
            'relative_deviation': ((current_value - baseline_mean) / baseline_mean * 100) if baseline_mean != 0 else 0
        }

        baseline_info = {
            'mean': baseline_mean,
            'std': baseline_std
        }

        feature_desc = self.feature_descriptions.get(feature_name, feature_name.replace('_', ' ').title())

        return self._generate_feature_explanation(
            feature_name, feature_desc, current_value, baseline_mean,
            deviation_info['deviation'], deviation_info['relative_deviation'], deviation_info
        )


# Factory function
def create_explanation_engine() -> ExplanationEngine:
    """Create an explanation engine with default configuration."""
    return ExplanationEngine()


# Convenience function
def explain_user_behavior(user_id: str,
                         date: str,
                         user_features: Dict[str, float],
                         baselines: Dict[str, Dict],
                         deviations: Dict[str, Dict] = None) -> UserExplanation:
    """
    Convenience function to explain user behavior.

    Args:
        user_id: User identifier
        date: Date of assessment
        user_features: Current feature values
        baselines: Baseline statistics for each feature
        deviations: Pre-computed deviations (if None, will be computed)

    Returns:
        UserExplanation object
    """
    engine = create_explanation_engine()

    # Compute deviations if not provided
    if deviations is None:
        deviations = {}
        for feature_name, current_value in user_features.items():
            if feature_name in baselines:
                baseline_mean = baselines[feature_name].get('mean', 0.0)
                baseline_std = baselines[feature_name].get('std', 1.0)
                if baseline_std == 0:
                    baseline_std = 1.0  # Avoid division by zero

                deviation = current_value - baseline_mean
                z_score = deviation / baseline_std if baseline_std != 0 else 0
                relative_deviation = (deviation / baseline_mean * 100) if baseline_mean != 0 else 0

                deviations[feature_name] = {
                    'deviation': deviation,
                    'z_score': z_score,
                    'relative_deviation': relative_deviation
                }

    return engine.generate_explanation(user_id, date, user_features, baselines, deviations)