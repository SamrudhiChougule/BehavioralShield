"""
Data processing service for BehavioralShield
Orchestrates data ingestion, feature engineering, baseline computation, and preparation for modeling
"""
import pandas as pd
import numpy as np
import os
import json
from typing import Dict, List, Optional, Tuple, Iterator, Any
import logging
from datetime import datetime, timedelta
import pickle

from backend.services.ingestion_service import LANLDataIngestor
from backend.core.feature_engineering.user_day_features import UserDayFeatureEngineer
from backend.core.behavioral_baseline.behavioral_baseline import BehavioralBaseline

logger = logging.getLogger(__name__)

class DataProcessingService:
    """
    Orchestrates the data processing pipeline for BehavioralShield.

    Handles the complete flow from raw LANL logs to user-day behavioral features
    with personal baselines, ready for machine learning models.
    """

    def __init__(self,
                 data_root_path: str = "./data",
                 model_artifacts_path: str = "./models",
                 baseline_window: int = 30):
        """
        Initialize data processing service.

        Args:
            data_root_path: Root directory for data files
            model_artifacts_path: Directory to store model artifacts and baselines
            baseline_window: Number of days to use for behavioral baseline computation
        """
        self.data_root_path = data_root_path
        self.model_artifacts_path = model_artifacts_path
        self.baseline_window = baseline_window

        # Initialize components
        self.ingestor = LANLDataIngestor(data_root_path=data_root_path)
        self.feature_engineer = UserDayFeatureEngineer()
        self.baseline_computer = BehavioralBaseline(baseline_window=baseline_window)

        # Processing state
        self.is_fitted = False
        self.feature_names = []
        self.processing_stats = {
            'auth_records_processed': 0,
            'redteam_records_processed': 0,
            'user_days_created': 0,
            'features_engineered': 0,
            'baselines_computed': 0
        }

        # Create directories
        os.makedirs(model_artifacts_path, exist_ok=True)
        os.makedirs(os.path.join(model_artifacts_path, "baselines"), exist_ok=True)
        os.makedirs(os.path.join(model_artifacts_path, "features"), exist_ok=True)

    def process_auth_data(self,
                         auth_filename: str = "auth.txt",
                         redteam_filename: str = "redteam.txt",
                         compute_baselines: bool = True,
                         save_artifacts: bool = True) -> pd.DataFrame:
        """
        Process authentication data through the complete pipeline.

        Args:
            auth_filename: Authentication file name
            redteam_filename: Redteam file name (for labeling/evaluation)
            compute_baselines: Whether to compute behavioral baselines
            save_artifacts: Whether to save processed artifacts to disk

        Returns:
            DataFrame with user-day features and baselines
        """
        logger.info("Starting data processing pipeline")

        # Reset stats
        self.processing_stats = {
            'auth_records_processed': 0,
            'redteam_records_processed': 0,
            'user_days_created': 0,
            'features_engineered': 0,
            'baselines_computed': 0
        }

        try:
            # Step 1: Ingest authentication data
            logger.info("Step 1: Ingesting authentication data")
            auth_chunks = self.ingestor.ingest_auth_data(
                filename=auth_filename,
                chunked=True
            )

            # Process chunks
            auth_chunks_list = []
            for chunk in auth_chunks:
                if not chunk.empty:
                    auth_chunks_list.append(chunk)
                    self.processing_stats['auth_records_processed'] += len(chunk)

            if not auth_chunks_list:
                raise ValueError("No authentication data ingested")

            # Combine chunks
            auth_df = pd.concat(auth_chunks_list, ignore_index=True)
            logger.info(f"Ingested {len(auth_df)} authentication records")

            # Step 2: Ingest redteam data (for evaluation labeling)
            logger.info("Step 2: Ingesting redteam data")
            try:
                redteam_chunks = self.ingestor.ingest_redteam_data(
                    filename=redteam_filename,
                    chunked=True
                )

                redteam_chunks_list = []
                for chunk in redteam_chunks:
                    if not chunk.empty:
                        redteam_chunks_list.append(chunk)
                        self.processing_stats['redteam_records_processed'] += len(chunk)

                if redteam_chunks_list:
                    redteam_df = pd.concat(redteam_chunks_list, ignore_index=True)
                    logger.info(f"Ingested {len(redteam_df)} redteam records")
                else:
                    redteam_df = pd.DataFrame()
                    logger.warning("No redteam data found")

            except FileNotFoundError:
                redteam_df = pd.DataFrame()
                logger.warning("Redteam file not found - continuing without labels")

            # Step 3: Feature engineering
            logger.info("Step 3: Engineering user-day behavioral features")
            features_df = self.feature_engineer.engineer_features(auth_df)
            self.feature_names = self.feature_engineer.get_feature_names()
            self.processing_stats['features_engineered'] = len(self.feature_names)
            self.processing_stats['user_days_created'] = len(features_df)

            logger.info(f"Engineered {len(self.feature_names)} features for {len(features_df)} user-day profiles")

            # Step 4: Add redteam labels if available
            if not redteam_df.empty:
                logger.info("Step 4: Adding redteam labels")
                features_df = self._add_redteam_labels(features_df, redteam_df)

            # Step 5: Compute behavioral baselines
            if compute_baselines:
                logger.info("Step 5: Computing behavioral baselines")
                self.baseline_computer.update_baseline(features_df)
                self.processing_stats['baselines_computed'] = len(self.baseline_computer.get_users_with_baselines())
                self.is_fitted = True

                # Add baseline deviation features
                features_df = self._add_baseline_deviations(features_df)

            # Step 6: Save artifacts if requested
            if save_artifacts:
                logger.info("Step 6: Saving processing artifacts")
                self._save_artifacts(features_df)

            logger.info("Data processing pipeline completed successfully")
            return features_df

        except Exception as e:
            logger.error(f"Error in data processing pipeline: {e}")
            raise

    def _add_redteam_labels(self, features_df: pd.DataFrame, redteam_df: pd.DataFrame) -> pd.DataFrame:
        """
        Add redteam labels to user-day features.

        Args:
            features_df: User-day features DataFrame
            redteam_df: Redteam events DataFrame

        Returns:
            Features DataFrame with redteam labels
        """
        logger.info("Adding redteam labels to user-day features")

        # Ensure timestamp columns are datetime
        if 'date' in features_df.columns:
            features_df['date'] = pd.to_datetime(features_df['date'])

        if len(redteam_df.columns) > 0:
            # Try to find timestamp column in redteam data
            time_cols = [col for col in redteam_df.columns if 'time' in col.lower()]
            if time_cols:
                redteam_timestamp_col = time_cols[0]
                redteam_df[redteam_timestamp_col] = pd.to_datetime(redteam_df[redteam_timestamp_col], errors='coerce')
                redteam_df['date'] = redteam_df[redteam_timestamp_col].dt.date

                # Find user column in redteam data
                user_cols = [col for col in redteam_df.columns if 'user' in col.lower()]
                if user_cols and 'dstuser' in redteam_df.columns:
                    redteam_user_col = 'dstuser'
                elif user_cols:
                    redteam_user_col = user_cols[0]
                else:
                    redteam_user_col = None

                if redteam_user_col:
                    # Create label: 1 if user-day has redteam activity, 0 otherwise
                    redteam_user_days = redteam_df.groupby([redteam_user_col, 'date']).size().reset_index(name='redteam_count')

                    # Merge with features
                    features_df = features_df.merge(
                        redteam_user_days[['dstuser', 'date', 'redteam_count']],
                        left_on=['user_id', 'date'],
                        right_on=['dstuser', 'date'],
                        how='left'
                    )

                    # Fill missing values with 0 (no redteam activity)
                    features_df['redteam_count'] = features_df['redteam_count'].fillna(0)
                    features_df['is_redteam'] = (features_df['redteam_count'] > 0).astype(int)

                    # Drop helper columns
                    features_df = features_df.drop(columns=['dstuser', 'redteam_count'], errors='ignore')

                    redteam_count = features_df['is_redteam'].sum()
                    logger.info(f"Labeled {redteam_count} user-days with redteam activity")
                else:
                    logger.warning("Could not identify user column in redteam data")
            else:
                logger.warning("Could not identify timestamp column in redteam data")
        else:
            logger.warning("Redteam DataFrame is empty")

        return features_df

    def _add_baseline_deviations(self, features_df: pd.DataFrame) -> pd.DataFrame:
        """
        Add baseline deviation features to the DataFrame.

        Args:
            features_df: User-day features DataFrame

        Returns:
            Features DataFrame with baseline deviation columns
        """
        logger.info("Adding baseline deviation features")

        # Copy to avoid modifying original
        df_with_deviations = features_df.copy()

        # For each feature, compute deviation from baseline
        for feature_name in self.feature_names:
            if feature_name in ['user_id', 'date']:
                continue

            # Compute deviation for each row
            deviations = []
            z_scores = []

            for _, row in df_with_deviations.iterrows():
                user_id = row['user_id']
                current_value = row[feature_name]

                # Get deviation from baseline computer
                deviation_dict = self.baseline_computer.compute_deviation(
                    user_id=user_id,
                    feature_name=feature_name,
                    current_value=current_value
                )

                if deviation_dict:
                    deviations.append(deviation_dict.get('absolute_deviation', 0.0))
                    z_scores.append(deviation_dict.get('z_score', 0.0))
                else:
                    # No baseline available
                    deviations.append(0.0)
                    z_scores.append(0.0)

            # Add deviation columns
            df_with_deviations[f'{feature_name}_deviation'] = deviations
            df_with_deviations[f'{feature_name}_z_score'] = z_scores

        logger.info(f"Added baseline deviation features for {len(self.feature_names)} features")
        return df_with_deviations

    def _save_artifacts(self, features_df: pd.DataFrame):
        """
        Save processing artifacts to disk.

        Args:
            features_df: Processed features DataFrame
        """
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")

        # Save features
        features_path = os.path.join(
            self.model_artifacts_path,
            "features",
            f"user_day_features_{timestamp}.parquet"
        )
        features_df.to_parquet(features_path, index=False)
        logger.info(f"Saved features to {features_path}")

        # Save feature names
        feature_names_path = os.path.join(
            self.model_artifacts_path,
            "features",
            f"feature_names_{timestamp}.json"
        )
        with open(feature_names_path, 'w') as f:
            json.dump(self.feature_names, f, indent=2)

        # Save baselines
        baselines_path = os.path.join(
            self.model_artifacts_path,
            "baselines",
            f"behavioral_baselines_{timestamp}.pkl"
        )
        self.baseline_computer.save_baselines(baselines_path)
        logger.info(f"Saved baselines to {baselines_path}")

        # Save processing stats
        stats_path = os.path.join(
            self.model_artifacts_path,
            f"processing_stats_{timestamp}.json"
        )
        stats_to_save = {
            'processing_stats': self.processing_stats,
            'timestamp': timestamp,
            'feature_count': len(self.feature_names),
            'user_day_count': len(features_df),
            'is_fitted': self.is_fitted
        }
        with open(stats_path, 'w') as f:
            json.dump(stats_to_save, f, indent=2)

        # Save latest artifacts (for easy loading)
        self._save_latest_artifacts(features_df, timestamp)

    def _save_latest_artifacts(self, features_df: pd.DataFrame, timestamp: str):
        """
        Save latest versions of artifacts for easy retrieval.

        Args:
            features_df: Processed features DataFrame
            timestamp: Current timestamp
        """
        # Save latest features
        latest_features_path = os.path.join(
            self.model_artifacts_path,
            "features",
            "latest_features.parquet"
        )
        features_df.to_parquet(latest_features_path, index=False)

        # Save latest feature names
        latest_feature_names_path = os.path.join(
            self.model_artifacts_path,
            "features",
            "latest_feature_names.json"
        )
        with open(latest_feature_names_path, 'w') as f:
            json.dump(self.feature_names, f, indent=2)

        # Save latest baselines
        latest_baselines_path = os.path.join(
            self.model_artifacts_path,
            "baselines",
            "latest_baselines.pkl"
        )
        self.baseline_computer.save_baselines(latest_baselines_path)

        logger.info("Saved latest artifacts")

    def load_latest_artifacts(self) -> Tuple[Optional[pd.DataFrame], List[str], bool]:
        """
        Load the latest processed artifacts.

        Returns:
            Tuple of (features_df, feature_names, is_fitted)
        """
        try:
            # Load latest features
            latest_features_path = os.path.join(
                self.model_artifacts_path,
                "features",
                "latest_features.parquet"
            )
            if os.path.exists(latest_features_path):
                features_df = pd.read_parquet(latest_features_path)
            else:
                logger.warning("Latest features not found")
                return None, [], False

            # Load latest feature names
            latest_feature_names_path = os.path.join(
                self.model_artifacts_path,
                "features",
                "latest_feature_names.json"
            )
            if os.path.exists(latest_feature_names_path):
                with open(latest_feature_names_path, 'r') as f:
                    feature_names = json.load(f)
            else:
                feature_names = []

            # Check if baselines exist and load them
            latest_baselines_path = os.path.join(
                self.model_artifacts_path,
                "baselines",
                "latest_baselines.pkl"
            )
            is_fitted = os.path.exists(latest_baselines_path)
            if is_fitted:
                self.baseline_computer.load_baselines(latest_baselines_path)

            self.is_fitted = is_fitted
            self.feature_names = feature_names

            logger.info(f"Loaded latest artifacts: {len(feature_names)} features, baselines: {is_fitted}")
            return features_df, feature_names, is_fitted

        except Exception as e:
            logger.error(f"Error loading latest artifacts: {e}")
            return None, [], False

    def get_processing_stats(self) -> Dict:
        """
        Get data processing statistics.

        Returns:
            Dictionary with processing statistics
        """
        return self.processing_stats.copy()

    def transform_new_data(self, auth_df: pd.DataFrame) -> pd.DataFrame:
        """
        Transform new authentication data using the fitted pipeline.

        Args:
            auth_df: New authentication data DataFrame

        Returns:
            DataFrame with user-day features (requires fitted pipeline)
        """
        if not self.is_fitted:
            raise RuntimeError("Pipeline must be fitted before transforming new data")

        logger.info("Transforming new authentication data")

        # Feature engineering
        features_df = self.feature_engineer.engineer_features(auth_df)

        # Add baseline deviations
        features_df = self._add_baseline_deviations(features_df)

        logger.info(f"Transformed {len(features_df)} user-days from new data")
        return features_df


# Factory function
def create_data_processing_service(data_root_path: str = "./data",
                                 model_artifacts_path: str = "./models",
                                 baseline_window: int = 30) -> DataProcessingService:
    """
    Create a data processing service.

    Args:
        data_root_path: Root directory for data files
        model_artifacts_path: Directory to store model artifacts
        baseline_window: Number of days for behavioral baseline computation

    Returns:
        DataProcessingService instance
    """
    return DataProcessingService(
        data_root_path=data_root_path,
        model_artifacts_path=model_artifacts_path,
        baseline_window=baseline_window
    )


# Example usage
def process_lanl_data(data_root_path: str = "./data",
                     auth_filename: str = "auth.txt",
                     redteam_filename: str = "redteam.txt") -> pd.DataFrame:
    """
    Convenience function to process LANL data through the complete pipeline.

    Args:
        data_root_path: Path to data directory
        auth_filename: Authentication file name
        redteam_filename: Redteam file name

    Returns:
        Processed user-day features DataFrame
    """
    processor = create_data_processing_service(data_root_path=data_root_path)
    return processor.process_auth_data(
        auth_filename=auth_filename,
        redteam_filename=redteam_filename,
        compute_baselines=True,
        save_artifacts=True
    )