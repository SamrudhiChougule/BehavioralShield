"""
Isolation Forest model for BehavioralShield
"""
import numpy as np
from sklearn.ensemble import IsolationForest
from typing import Optional
import joblib
import os
from dotenv import load_dotenv

load_dotenv()

class IsolationForestModel:
    def __init__(self,
                 n_estimators: int = None,
                 contamination: float = None,
                 random_state: int = None):
        """
        Initialize Isolation Forest model.

        Args:
            n_estimators: Number of estimators (default from env)
            contamination: Expected proportion of outliers (default from env)
            random_state: Random seed (default from env)
        """
        self.n_estimators = n_estimators or int(os.getenv("ISOLATION_FOREST_N_ESTIMATORS", 100))
        self.contamination = contamination or float(os.getenv("ISOLATION_FOREST_CONTAMINATION", 0.1))
        self.random_state = random_state or int(os.getenv("RANDOM_SEED", 42))

        self.model = IsolationForest(
            n_estimators=self.n_estimators,
            contamination=self.contamination,
            random_state=self.random_state,
            n_jobs=-1
        )
        self.is_fitted = False

    def fit(self, X):
        """
        Fit the Isolation Forest model.

        Args:
            X: Training data (numpy array or pandas DataFrame)
        """
        self.model.fit(X)
        self.is_fitted = True
        return self

    def predict(self, X):
        """
        Predict outliers (-1 for outliers, 1 for inliers).

        Args:
            X: Data to predict

        Returns:
            Predictions (-1 for outliers, 1 for inliers)
        """
        if not self.is_fitted:
            raise RuntimeError("Model must be fitted before prediction")
        return self.model.predict(X)

    def decision_function(self, X):
        """
        Return the anomaly scores.

        Args:
            X: Data to score

        Returns:
            Anomaly scores (lower means more anomalous)
        """
        if not self.is_fitted:
            raise RuntimeError("Model must be fitted before scoring")
        return self.model.decision_function(X)

    def save_model(self, filepath: str):
        """
        Save the trained model to disk.

        Args:
            filepath: Path to save the model
        """
        if not self.is_fitted:
            raise RuntimeError("Cannot save unfitted model")
        joblib.dump(self.model, filepath)

    def load_model(self, filepath: str):
        """
        Load a trained model from disk.

        Args:
            filepath: Path to the saved model
        """
        self.model = joblib.load(filepath)
        self.is_fitted = True