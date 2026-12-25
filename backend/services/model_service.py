"""
Model service for BehavioralShield
Orchestrates machine learning models including Isolation Forest and Autoencoder
"""
import pandas as pd
import numpy as np
import os
import joblib
from typing import Dict, List, Optional, Tuple, Any, Union
import logging
from datetime import datetime

from backend.models.isolation_forest import IsolationForestModel
from backend.core.scoring.risk_scorer import RiskScorer, RiskScore
from backend.core.explainability.explanation_engine import ExplanationEngine, UserExplanation

logger = logging.getLogger(__name__)

class ModelService:
    """
    Orchestrates machine learning models for BehavioralShield.

    Handles model training, prediction, anomaly scoring, and integration
    with risk scoring and explanation generation.
    """

    def __init__(self,
                 model_artifacts_path: str = "./models",
                 contamination: float = 0.1,
                 n_estimators: int = 100,
                 random_seed: int = 42):
        """
        Initialize model service.

        Args:
            model_artifacts_path: Directory to store model artifacts
            contamination: Expected proportion of outliers for Isolation Forest
            n_estimators: Number of estimators for Isolation Forest
            random_seed: Random seed for reproducibility
        """
        self.model_artifacts_path = model_artifacts_path
        self.contamination = contamination
        self.n_estimators = n_estimators
        self.random_seed = random_seed

        # Initialize models
        self.isolation_forest = IsolationForestModel(
            n_estimators=n_estimators,
            contamination=contamination,
            random_state=random_seed
        )

        # Initialize supporting components
        self.risk_scorer = RiskScorer()
        self.explanation_engine = ExplanationEngine()

        # Model state
        self.is_trained = False
        self.feature_names = []
        self.training_stats = {
            'training_samples': 0,
            'anomalies_detected': 0,
            'training_time_seconds': 0
        }

        # Create directories
        os.makedirs(model_artifacts_path, exist_ok=True)

    def train_isolation_forest(self,
                              features_df: pd.DataFrame,
                              feature_names: Optional[List[str]] = None,
                              save_model: bool = True) -> IsolationForestModel:
        """
        Train the Isolation Forest model.

        Args:
            features_df: DataFrame containing features for training
            feature_names: List of feature column names to use for training
            save_model: Whether to save the trained model to disk

        Returns:
            Trained IsolationForestModel instance
        """
        logger.info("Starting Isolation Forest training")

        start_time = datetime.now()

        # Determine feature columns
        if feature_names is None:
            # Exclude non-feature columns
            exclude_cols = ['user_id', 'date', 'is_redteam', 'redteam_count']
            feature_names = [col for col in features_df.columns
                           if col not in exclude_cols and
                           pd.api.types.is_numeric_dtype(features_df[col])]

        self.feature_names = feature_names

        # Prepare training data
        X = features_df[feature_names].values

        # Handle missing values
        from sklearn.impute import SimpleImputer
        imputer = SimpleImputer(strategy='median')
        X_imputed = imputer.fit_transform(X)

        logger.info(f"Training Isolation Forest on {X_imputed.shape[0]} samples with {X_imputed.shape[1]} features")

        # Train model
        self.isolation_forest.fit(X_imputed)
        self.is_trained = True

        # Calculate training statistics
        end_time = datetime.now()
        training_time = (end_time - start_time).total_seconds()

        # Get anomaly predictions on training data
        train_predictions = self.isolation_forest.predict(X_imputed)
        train_scores = self.isolation_forest.decision_function(X_imputed)

        anomalies_count = (train_predictions == -1).sum()
        anomaly_percentage = (anomalies_count / len(train_predictions)) * 100

        self.training_stats = {
            'training_samples': len(X_imputed),
            'anomalies_detected': int(anomalies_count),
            'anomaly_percentage': float(anomaly_percentage),
            'training_time_seconds': training_time,
            'feature_count': len(feature_names),
            'contamination_setting': self.contamination,
            'n_estimators': self.n_estimators
        }

        logger.info(f"Isolation Forest training completed in {training_time:.2f} seconds")
        logger.info(f"Detected {anomalies_count} anomalies ({anomaly_percentage:.2f}%) in training data")

        # Save model if requested
        if save_model:
            self._save_model()

        return self.isolation_forest

    def predict_anomalies(self,
                         features_df: pd.DataFrame,
                         feature_names: Optional[List[str]] = None) -> Tuple[np.ndarray, np.ndarray]:
        """
        Predict anomalies using the trained Isolation Forest model.

        Args:
            features_df: DataFrame containing features for prediction
            feature_names: List of feature column names to use for prediction

        Returns:
            Tuple of (predictions, scores) where predictions are -1 (anomaly) or 1 (normal)
            and scores are anomaly scores (lower = more anomalous)
        """
        if not self.is_trained:
            raise RuntimeError("Model must be trained before making predictions")

        # Determine feature columns
        if feature_names is None:
            feature_names = self.feature_names

        # Validate features
        missing_features = [f for f in feature_names if f not in features_df.columns]
        if missing_features:
            raise ValueError(f"Missing features: {missing_features}")

        # Prepare data
        X = features_df[feature_names].values

        # Handle missing values using same imputation as training (would need to save imputer)
        # For now, we'll use median imputation on the prediction data
        from sklearn.impute import SimpleImputer
        imputer = SimpleImputer(strategy='median')
        X_imputed = imputer.fit_transform(X)

        # Make predictions
        predictions = self.isolation_forest.predict(X_imputed)
        scores = self.isolation_forest.decision_function(X_imputed)

        anomalies_count = (predictions == -1).sum()
        logger.info(f"Predicted {anomalies_count} anomalies out of {len(predictions)} samples")

        return predictions, scores

    def compute_risk_scores(self,
                           features_df: pd.DataFrame,
                           anomaly_predictions: np.ndarray,
                           anomaly_scores: np.ndarray,
                           baselines_available: bool = True) -> List[RiskScore]:
        """
        Compute risk scores for users based on model outputs and behavioral signals.

        Args:
            features_df: DataFrame containing user-day features
            anomaly_predictions: Model predictions (-1 for anomaly, 1 for normal)
            anomaly_scores: Model anomaly scores (lower = more anomalous)
            baselines_available: Whether behavioral baselines are available

        Returns:
            List of RiskScore objects
        """
        logger.info("Computing risk scores from model outputs")

        risk_scores = []

        # Normalize anomaly scores to 0-1 range (where 1 = most anomalous)
        # Isolation Forest scores: lower = more anomalous, so we invert and normalize
        if len(anomaly_scores) > 0:
            min_score = np.min(anomaly_scores)
            max_score = np.max(anomaly_scores)
            if max_score - min_score > 0:
                normalized_anomaly_scores = (max_score - anomaly_scores) / (max_score - min_score)
            else:
                normalized_anomaly_scores = np.zeros_like(anomaly_scores)
        else:
            normalized_anomaly_scores = np.array([])

        # Process each user-day
        for idx, row in features_df.iterrows():
            user_id = row['user_id']
            date = row['date']

            # Get model outputs for this sample
            if idx < len(anomaly_predictions):
                is_anomaly = anomaly_predictions[idx] == -1
                anomaly_score = normalized_anomaly_scores[idx] if len(normalized_anomaly_scores) > idx else 0.0
            else:
                is_anomaly = False
                anomaly_score = 0.0

            # Prepare behavioral signals for risk scoring
            behavioral_signals = {}

            # Signal 1: Behavioral deviation (from anomaly score)
            behavioral_signals['behavioral_deviation'] = float(anomaly_score)

            # Signal 2: New destinations (if feature available)
            if 'new_destination_count' in row:
                # Normalize by typical range (this would be calibrated in practice)
                new_dest_val = min(row['new_destination_count'] / 10.0, 1.0)  # Assume >10 is max
                behavioral_signals['new_destinations'] = float(new_dest_val)

            # Signal 3: Off-hours activity (if feature available)
            if 'off_hours_ratio' in row:
                behavioral_signals['off_hours_activity'] = float(row['off_hours_ratio'])

            # Signal 4: Authentication increase (would need historical comparison)
            # For now, use auth count normalized
            if 'auth_count' in row:
                # This would be compared to historical baseline in practice
                auth_val = min(row['auth_count'] / 50.0, 1.0)  # Assume >50 is high
                behavioral_signals['authentication_increase'] = float(auth_val)

            # Signal 5: Failed attempts (if feature available)
            if 'failed_auth_count' in row:
                total_auth = row.get('auth_count', 1)
                fail_ratio = row['failed_auth_count'] / max(total_auth, 1)
                behavioral_signals['failed_attempts'] = float(min(fail_ratio * 2, 1.0))  # Scale up

            # Compute risk score
            risk_score_obj = self.risk_scorer.compute_risk_score(
                user_id=str(user_id),
                date=date,
                behavioral_signals=behavioral_signals
            )

            # Override with model-based assessment if significantly anomalous
            if is_anomaly and anomaly_score > 0.7:  # Strong anomaly signal
                # Boost the risk score based on model confidence
                model_boost = anomaly_score * 30  # Up to 30 points boost
                risk_score_obj.raw_score = min(100.0, risk_score_obj.raw_score + model_boost)
                risk_score_obj.normalized_score = risk_score_obj.raw_score / 100.0
                risk_score_obj.risk_level = self.risk_scorer._determine_risk_level(risk_score_obj.raw_score)

                # Update explanation to include model detection
                model_explanation = f"Isolation Forest model detected anomalous behavior (score: {anomaly_score:.3f})"
                if risk_score_obj.explanation:
                    risk_score_obj.explanation += f"; {model_explanation}"
                else:
                    risk_score_obj.explanation = model_explanation

            risk_scores.append(risk_score_obj)

        logger.info(f"Computed risk scores for {len(risk_scores)} user-days")
        return risk_scores

    def generate_explanations(self,
                             features_df: pd.DataFrame,
                             risk_scores: List[RiskScore],
                             baselines_dict: Optional[Dict] = None) -> List[UserExplanation]:
        """
        Generate explanations for anomalous behavior.

        Args:
            features_df: DataFrame containing user-day features
            risk_scores: List of risk scores corresponding to features_df rows
            baselines_dict: Baseline statistics for features (optional)

        Returns:
            List of UserExplanation objects
        """
        logger.info("Generating explanations for user behavior")

        explanations = []

        # Prepare baselines if not provided
        if baselines_dict is None:
            # This would typically come from the baseline computer
            baselines_dict = {}
            # For now, we'll compute simple statistics from the features themselves
            # In practice, this would come from the BehavioralBaseline component
            for feature in self.feature_names:
                if feature in features_df.columns:
                    vals = features_df[feature].dropna()
                    if len(vals) > 0:
                        baselines_dict[feature] = {
                            'mean': float(vals.mean()),
                            'std': float(vals.std()),
                            'count': len(vals)
                        }

        # Generate explanation for each user-day
        for idx, row in features_df.iterrows():
            if idx < len(risk_scores):
                risk_score = risk_scores[idx]
                user_id = row['user_id']
                date = row['date']

                # Extract feature values
                user_features = {}
                for feature in self.feature_names:
                    if feature in row:
                        user_features[feature] = float(row[feature])

                # Generate explanation
                explanation = self.explanation_engine.generate_explanation(
                    user_id=str(user_id),
                    date=date,
                    user_features=user_features,
                    baselines=baselines_dict,
                    deviations={},  # Would be computed in practice
                    risk_score=risk_score.raw_score,
                    risk_level=risk_score.risk_level.value
                )

                explanations.append(explanation)

        logger.info(f"Generated {len(explanations)} explanations")
        return explanations

    def _save_model(self):
        """Save the trained model and artifacts to disk."""
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")

        # Save Isolation Forest model
        model_path = os.path.join(
            self.model_artifacts_path,
            f"isolation_forest_model_{timestamp}.pkl"
        )
        self.isolation_forest.save_model(model_path)
        logger.info(f"Saved Isolation Forest model to {model_path}")

        # Save feature names
        features_path = os.path.join(
            self.model_artifacts_path,
            f"feature_names_{timestamp}.json"
        )
        import json
        with open(features_path, 'w') as f:
            json.dump(self.feature_names, f)

        # Save model metadata
        metadata_path = os.path.join(
            self.model_artifacts_path,
            f"model_metadata_{timestamp}.json"
        )
        metadata = {
            'model_type': 'IsolationForest',
            'timestamp': timestamp,
            'training_stats': self.training_stats,
            'hyperparameters': {
                'contamination': self.contamination,
                'n_estimators': self.n_estimators,
                'random_seed': self.random_seed
            },
            'feature_count': len(self.feature_names),
            'is_trained': self.is_trained
        }
        with open(metadata_path, 'w') as f:
            json.dump(metadata, f, indent=2)

        # Save latest model
        latest_model_path = os.path.join(self.model_artifacts_path, "latest_model.pkl")
        self.isolation_forest.save_model(latest_model_path)

        latest_features_path = os.path.join(self.model_artifacts_path, "latest_feature_names.json")
        with open(latest_features_path, 'w') as f:
            json.dump(self.feature_names, f)

        latest_metadata_path = os.path.join(self.model_artifacts_path, "latest_model_metadata.json")
        with open(latest_metadata_path, 'w') as f:
            json.dump(metadata, f, indent=2)

        logger.info("Saved latest model artifacts")

    def load_model(self, model_path: Optional[str] = None):
        """
        Load a trained model from disk.

        Args:
            model_path: Path to model file (if None, loads latest model)
        """
        if model_path is None:
            model_path = os.path.join(self.model_artifacts_path, "latest_model.pkl")

        if not os.path.exists(model_path):
            raise FileNotFoundError(f"Model file not found: {model_path}")

        # Load Isolation Forest model
        self.isolation_forest.load_model(model_path)
        self.is_trained = True

        # Load feature names
        if model_path.endswith(".pkl"):
            # Try to find corresponding feature names file
            base_path = model_path.replace("_model.pkl", "")
            feature_names_path = base_path + "_feature_names.json"
            if not os.path.exists(feature_names_path):
                feature_names_path = os.path.join(self.model_artifacts_path, "latest_feature_names.json")

            if os.path.exists(feature_names_path):
                import json
                with open(feature_names_path, 'r') as f:
                    self.feature_names = json.load(f)
            else:
                self.feature_names = []

        # Load metadata if available
        metadata_path = model_path.replace("_model.pkl", "_metadata.json")
        if not os.path.exists(metadata_path):
            metadata_path = os.path.join(self.model_artifacts_path, "latest_model_metadata.json")

        if os.path.exists(metadata_path):
            import json
            with open(metadata_path, 'r') as f:
                metadata = json.load(f)
                self.training_stats = metadata.get('training_stats', {})

        logger.info(f"Loaded model from {model_path}")
        logger.info(f"Model features: {len(self.feature_names)}")

    def get_model_info(self) -> Dict:
        """
        Get information about the current model.

        Returns:
            Dictionary with model information
        """
        return {
            'is_trained': self.is_trained,
            'model_type': 'IsolationForest',
            'feature_count': len(self.feature_names),
            'feature_names': self.feature_names.copy(),
            'training_stats': self.training_stats.copy(),
            'hyperparameters': {
                'contamination': self.contamination,
                'n_estimators': self.n_estimators,
                'random_seed': self.random_seed
            }
        }

    def predict_with_explanation(self,
                                features_df: pd.DataFrame) -> Tuple[List[RiskScore], List[UserExplanation]]:
        """
        Complete prediction pipeline: detect anomalies, compute risk scores, generate explanations.

        Args:
            features_df: DataFrame containing user-day features

        Returns:
            Tuple of (risk_scores, explanations)
        """
        logger.info("Running complete prediction pipeline")

        # Step 1: Predict anomalies
        predictions, scores = self.predict_anomalies(features_df)

        # Step 2: Compute risk scores
        risk_scores = self.compute_risk_scores(features_df, predictions, scores)

        # Step 3: Generate explanations
        explanations = self.generate_explanations(features_df, risk_scores)

        logger.info(f"Complete pipeline: {len(risk_scores)} risk scores, {len(explanations)} explanations")

        return risk_scores, explanations


# Factory function
def create_model_service(model_artifacts_path: str = "./models",
                        contamination: float = 0.1,
                        n_estimators: int = 100,
                        random_seed: int = 42) -> ModelService:
    """
    Create a model service.

    Args:
        model_artifacts_path: Directory to store model artifacts
        contamination: Expected proportion of outliers for Isolation Forest
        n_estimators: Number of estimators for Isolation Forest
        random_seed: Random seed for reproducibility

    Returns:
        ModelService instance
    """
    return ModelService(
        model_artifacts_path=model_artifacts_path,
        contamination=contamination,
        n_estimators=n_estimators,
        random_seed=random_seed
    )


# Example usage function
def train_and_predict_model(features_df: pd.DataFrame,
                           model_artifacts_path: str = "./models") -> Tuple[List[RiskScore], List[UserExplanation]]:
    """
    Convenience function to train model and make predictions.

    Args:
        features_df: DataFrame containing user-day features
        model_artifacts_path: Path to store model artifacts

    Returns:
        Tuple of (risk_scores, explanations)
    """
    # Create service
    model_service = create_model_service(model_artifacts_path=model_artifacts_path)

    # Train model
    model_service.train_isolation_forest(features_df)

    # Make predictions and generate explanations
    risk_scores, explanations = model_service.predict_with_explanation(features_df)

    return risk_scores, explanations