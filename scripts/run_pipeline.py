import os
import sys
import re
import pandas as pd
import numpy as np
from datetime import datetime, timedelta
import pickle
import json
from sklearn.ensemble import IsolationForest
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import precision_score, recall_score, f1_score, roc_auc_score, average_precision_score

# Add backend to path
sys.path.insert(0, 'backend')

from backend.services.ingestion_service import create_lanl_ingestor
from backend.core.feature_engineering.user_day_features import UserDayFeatureEngineer
from backend.core.behavioral_baseline.behavioral_baseline import BehavioralBaseline
from backend.core.scoring.risk_scorer import RiskScorer

# LANL dataset reference date: day 1 = this date
# This is an approximation for the demo; actual dataset start date may vary
LANL_REFERENCE_DATE = pd.Timestamp('2015-01-01')

def main():
    print("=== BehavioralShield Pipeline ===")
    print("Processing auth.txt.gz in chunks, training Isolation Forest, generating risk scores.")

    from dotenv import load_dotenv
    load_dotenv()

    # Configuration from environment
    LANL_DATA_ROOT = os.environ.get('LANL_DATA_ROOT', os.path.join('.', 'data', 'raw'))
    AUTH_FILE = os.environ.get('LANL_AUTH_FILE', 'auth.txt.gz')
    REDTEAM_FILE = os.environ.get('LANL_REDTEAM_FILE', os.environ.get('LANL_REDTANK_FILE', 'redteam.txt.gz'))
    CHUNK_SIZE = int(os.environ.get('CHUNK_SIZE', 10000))
    MAX_ROWS = int(os.environ.get('MAX_ROWS', 200000))  # Process only first 200,000 rows for initial test
    OUTPUT_DIR = os.environ.get('DATA_ROOT_PATH', os.path.join('.', 'data'))
    os.makedirs(OUTPUT_DIR, exist_ok=True)

    print(f"LANL Data Root: {LANL_DATA_ROOT}")
    print(f"Auth File: {AUTH_FILE}")
    print(f"Redteam File: {REDTEAM_FILE}")
    print(f"Output Dir: {OUTPUT_DIR}")
    print(f"Max Rows to Process: {MAX_ROWS:,}")
    print()

    # Initialize ingestion
    print("Initializing ingestion...")
    ingestor = create_lanl_ingestor(chunk_size=CHUNK_SIZE)

    # Initialize feature engineer with only the features we want
    # We want: auth_count, successful_auth_count, failed_auth_count, success_ratio,
    # unique_source_computers, unique_destination_computers, unique_destination_users,
    # off_hours_count, first_activity_hour, last_activity_hour
    # We'll turn off activity_patterns, novelty, and sequential_patterns to avoid extra features.
    feature_config = {
        'basic_counts': True,
        'success_rates': True,
        'uniqueness': True,
        'temporal_patterns': True,
        'activity_patterns': False,   # we don't want auth_type_ratio, logon_type_ratio
        'novelty': False,             # we don't want new_destination counts
        'sequential_patterns': False
    }
    feature_engineer = UserDayFeatureEngineer(feature_config=feature_config)

    # Function to filter out computer/service accounts
    def is_real_user(username: str) -> bool:
        """
        Filter out computer accounts and anonymous logons.

        Rules for LANL dataset:
        - Exclude accounts with $ before @ (e.g., C100$@DOM1) - computer accounts
        - Exclude ANONYMOUS LOGON@* - anonymous logons
        - Exclude accounts ending with @C#### (e.g., U33@C1700, LOCAL SERVICE@C2493) - computer accounts
        - Exclude service accounts: LOCAL SERVICE@*, NETWORK SERVICE@*, SYSTEM@*
        """
        if not isinstance(username, str):
            return False
        username = username.strip()

        # Rule 1: Exclude computer accounts with $ before @ (e.g., C100$@DOM1)
        if '$' in username.split('@')[0]:
            return False

        # Rule 2: Exclude ANONYMOUS LOGON accounts
        if username.startswith('ANONYMOUS LOGON'):
            return False

        # Rule 3: Exclude service/system accounts by prefix
        service_prefixes = ('LOCAL SERVICE@', 'NETWORK SERVICE@', 'SYSTEM@')
        if username.startswith(service_prefixes):
            return False

        # Rule 4: Exclude accounts ending with @C followed by digits (computer accounts)
        # Pattern: anything@C#### where #### is digits
        if re.search(r'@C\d+$', username):
            return False

        return True

    # We will not use baseline for this first run to avoid complexity.
    # We'll train Isolation Forest directly on the features.
    # If we want to use baseline, we can add it later.
    use_baseline = False
    if use_baseline:
        baseline_computer = BehavioralBaseline(baseline_window=30)
    else:
        baseline_computer = None

    # Initialize RiskScorer for converting anomaly scores to 0-100 risk score
    # We'll create a custom signal: anomaly_score (normalized to 0-1 where 1 is most anomalous)
    risk_scorer = RiskScorer()
    # We'll adjust the weights later; for now we'll create a simple mapping.

    # Processing variables
    processed_rows = 0
    chunks_processed = 0
    feature_chunks = []  # list of feature DataFrames
    start_time = datetime.now()

    print("\nReading auth.txt.gz in chunks...")
    try:
        auth_chunks = ingestor.ingest_auth_data(
            filename=AUTH_FILE,
            chunked=True,
            use_lanl_root=True
        )

        for chunk_number, chunk in enumerate(auth_chunks):
            if chunk is None or chunk.empty:
                continue

            # Clean the chunk - timestamp is now day numbers (LANL format)
            # Convert day numbers to actual datetime using reference date
            if 'timestamp' in chunk.columns:
                # timestamp column contains day numbers (1, 2, 3...)
                # Convert to datetime: reference_date + (day_number - 1) days
                chunk['timestamp'] = LANL_REFERENCE_DATE + pd.to_timedelta(chunk['timestamp'] - 1, unit='D')
            # Remove rows with invalid timestamp
            chunk = chunk.dropna(subset=['timestamp'])
            if chunk.empty:
                continue

            # Filter out computer/service accounts before feature engineering
            # Keep only real users (not ending with $, not ANONYMOUS LOGON)
            chunk = chunk[chunk['src_user'].apply(is_real_user)]
            if chunk.empty:
                continue

            # Engineer features
            features_df = feature_engineer.engineer_features(
                chunk,
                user_id_col='src_user',
                timestamp_col='timestamp'
            )

            # The feature engineer returns a DataFrame with columns: user_id, date, and the features.
            # We want to keep only the feature columns for modeling, but we also need user_id and date for later?
            # For training Isolation Forest, we only need the feature columns.
            # We'll save the user_id and date for later use in explanations and evaluation.
            # We'll keep them in the feature DataFrame as well.

            feature_chunks.append(features_df)
            processed_rows += len(chunk)
            chunks_processed += 1

            print(f"  Chunk {chunk_number+1}: {len(chunk):,} auth rows -> {len(features_df):,} feature rows. Total processed: {processed_rows:,}")

            if processed_rows >= MAX_ROWS:
                print(f"Reached max rows ({MAX_ROWS:,}). Stopping.")
                break

    except Exception as e:
        print(f"Error during ingestion: {e}")
        import traceback
        traceback.print_exc()
        return

    if not feature_chunks:
        print("No feature data generated.")
        return

    # Combine all feature chunks
    print("\nCombining feature chunks...")
    features_df = pd.concat(feature_chunks, ignore_index=True)
    print(f"Combined features shape: {features_df.shape}")

    # Select only the desired features for modeling
    desired_features = [
        'auth_count',
        'successful_auth_count',
        'failed_auth_count',
        'success_ratio',
        'unique_source_computers',
        'unique_destination_computers',
        'unique_destination_users',
        'off_hours_count',
        'first_activity_hour',
        'last_activity_hour'
    ]
    # Check which desired features are present
    available_features = [f for f in desired_features if f in features_df.columns]
    missing_features = [f for f in desired_features if f not in features_df.columns]
    if missing_features:
        print(f"Warning: Missing features: {missing_features}")
    print(f"Using {len(available_features)} features for modeling: {available_features}")

    # Ensure we have at least one feature
    if not available_features:
        print("Error: No features selected for modeling.")
        return

    X = features_df[available_features].copy()

    # Handle missing values: fill with 0 for simplicity (or median)
    # Since we engineered counts, missing should be 0, but just in case.
    X = X.fillna(0)

    # Standardize features (important for Isolation Forest)
    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(X)

    print(f"\nTraining Isolation Forest on {X_scaled.shape[0]} samples, {X_scaled.shape[1]} features...")
    # Train Isolation Forest
    # We'll set contamination to 0.1 as a starting point; we can adjust later.
    iso_forest = IsolationForest(
        n_estimators=100,
        max_samples='auto',
        contamination=0.1,
        random_state=42,
        n_jobs=-1
    )
    iso_forest.fit(X_scaled)

    # Get anomaly scores and predictions
    # decision_function: the lower, the more abnormal.
    # predict: returns 1 for inliers, -1 for outliers.
    anomaly_scores = iso_forest.decision_function(X_scaled)
    predictions = iso_forest.predict(X_scaled)  # -1 for outlier, 1 for inlier

    # Convert anomaly scores to 0-1 range where 1 is most anomalous
    # Since lower scores are more anomalous, we invert: 1 - (score - min) / (max - min)
    min_score = np.nanmin(anomaly_scores)
    max_score = np.nanmax(anomaly_scores)
    if max_score - min_score > 0:
        anomaly_score_normalized = 1 - (anomaly_scores - min_score) / (max_score - min_score)
    else:
        anomaly_score_normalized = np.zeros_like(anomaly_scores)

    # Convert to risk score: 0-100 where higher is more risky
    risk_scores = anomaly_score_normalized * 100

    # Add results to features_df
    features_df['anomaly_score'] = anomaly_score_normalized
    features_df['risk_score'] = risk_scores
    features_df['is_anomaly'] = (predictions == -1).astype(int)  # 1 if anomaly, 0 if normal

    print(f"\nTraining complete.")
    print(f"Number of anomalies detected (Isolation Forest): {np.sum(predictions == -1):,}")
    print(f"Anomaly percentage: {100.0 * np.sum(predictions == -1) / len(predictions):.2f}%")

    # Save the model and scaler
    model_path = os.path.join(OUTPUT_DIR, 'isolation_forest_model.joblib')
    scaler_path = os.path.join(OUTPUT_DIR, 'feature_scaler.joblib')
    features_path = os.path.join(OUTPUT_DIR, 'features.parquet')
    predictions_path = os.path.join(OUTPUT_DIR, 'predictions.parquet')

    print(f"\nSaving artifacts...")
    # Save model
    with open(model_path, 'wb') as f:
        pickle.dump(iso_forest, f)
    # Save scaler
    with open(scaler_path, 'wb') as f:
        pickle.dump(scaler, f)
    # Save features (including risk scores, etc.)
    features_df.to_parquet(features_path, index=False)
    # Save predictions (we can save a subset)
    predictions_df = features_df[[user_id_col, 'date', 'anomaly_score', 'risk_score', 'is_anomaly']].copy()
    predictions_df.to_parquet(predictions_path, infer_schema=False)

    print(f"Model saved to: {model_path}")
    print(f"Scaler saved to: {scaler_path}")
    print(f"Features saved to: {features_path}")
    print(f"Predictions saved to: {predictions_path}")

    # Now, evaluate against redteam.txt if we want
    # We'll skip for now to keep it simple, but we can add later.
    print("\nSkipping redteam evaluation for this first run.")
    print("To add evaluation, we would need to process redteam.txt to create user-day labels.")

    # Calculate some basic statistics
    end_time = datetime.now()
    elapsed = end_time - start_time
    print(f"\n=== Pipeline Completed Successfully ===")
    print(f"Total processing time: {elapsed}")
    print(f"Auth rows processed: {processed_rows:,}")
    print(f"Feature rows (user-days) generated: {len(features_df):,}")
    print(f"Number of unique users: {features_df['src_user'].nunique():,}")
    print(f"Number of anomalies detected: {np.sum(predictions == -1):,}")
    print(f"Anomaly rate: {100.0 * np.sum(predictions == -1) / len(features_df):.2f}%")
    print(f"Average risk score: {np.mean(risk_scores):.2f}")
    print(f"Max risk score: {np.max(risk_scores):.2f}")

    # Save metrics to JSON
    metrics = {
        'processing_time_seconds': elapsed.total_seconds(),
        'auth_rows_processed': int(processed_rows),
        'user_days_generated': int(len(features_df)),
        'unique_users': int(features_df['src_user'].nunique()),
        'anomalies_detected': int(np.sum(predictions == -1)),
        'anomaly_percentage': float(100.0 * np.sum(predictions == -1) / len(features_df)),
        'average_risk_score': float(np.mean(risk_scores)),
        'max_risk_score': float(np.max(risk_scores)),
        'min_risk_score': float(np.min(risk_scores)),
        'model_path': model_path,
        'scaler_path': scaler_path,
        'features_path': features_path,
        'predictions_path': predictions_path
    }
    metrics_path = os.path.join(OUTPUT_DIR, 'metrics.json')
    with open(metrics_path, 'w') as f:
        json.dump(metrics, f, indent=2)
    print(f"Metrics saved to: {metrics_path}")

    print("\n=== Done ===")

if __name__ == "__main__":
    main()