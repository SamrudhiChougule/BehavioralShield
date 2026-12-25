import os
import sys
import pandas as pd
import numpy as np
from datetime import datetime
import json

# Add backend to path if needed
sys.path.insert(0, 'backend')

def main():
    print("=== Redteam Evaluation & Explanation Generation ===")

    from dotenv import load_dotenv
    load_dotenv()

    # Configuration from environment
    LANL_DATA_ROOT = os.environ.get('LANL_DATA_ROOT', os.path.join('.', 'data', 'raw'))
    RESULTS_DIR = os.environ.get('DATA_ROOT_PATH', os.path.join('.', 'data'))

    FEATURES_PATH = os.path.join(RESULTS_DIR, 'features.parquet')
    PREDICTIONS_PATH = os.path.join(RESULTS_DIR, 'predictions.parquet')
    MODEL_PATH = os.path.join(RESULTS_DIR, 'isolation_forest_model.joblib')
    SCALER_PATH = os.path.join(RESULTS_DIR, 'feature_scaler.joblib')

    REDTEAM_FILE = os.path.join(LANL_DATA_ROOT, 'redteam.txt')

    EVAL_METRICS_PATH = os.path.join(RESULTS_DIR, 'evaluation_metrics.json')
    EXPLANATIONS_PATH = os.path.join(RESULTS_DIR, 'explanations.parquet')

    print(f"LANL Data Root: {LANL_DATA_ROOT}")
    print(f"Results Dir: {RESULTS_DIR}")
    print(f"Features: {FEATURES_PATH}")
    print(f"Predictions: {PREDICTIONS_PATH}")
    print(f"Redteam file: {REDTEAM_FILE}")
    print()

    # Check that required files exist
    for path in [FEATURES_PATH, PREDICTIONS_PATH, REDTEAM_FILE]:
        if not os.path.exists(path):
            print(f"ERROR: Required file not found: {path}")
            return

    # Load features and predictions
    print("\nLoading features and predictions...")
    features_df = pd.read_parquet(FEATURES_PATH)
    predictions_df = pd.read_parquet(PREDICTIONS_PATH)

    # Ensure they have the same index (they should be aligned if saved in same order)
    # We'll merge on src_user and date to be safe.
    # The features_df has src_user and date columns (from the pipeline).
    # predictions_df also has src_user and date.
    df = features_df.merge(predictions_df, on=['src_user', 'date'], how='inner')
    print(f"Merged dataset shape: {df.shape}")

    # Determine which columns are the features used for modeling (we know from the pipeline)
    # We can exclude the added columns: anomaly_score, risk_score, is_anomaly, and the identifiers.
    feature_cols = [c for c in df.columns if c not in ['src_user', 'date', 'anomaly_score', 'risk_score', 'is_anomaly']]
    print(f"Number of features: {len(feature_cols)}")

    # Load redteam.txt to create ground truth labels
    print("\nLoading redteam.txt...")
    # The redteam file is tab-separated? Actually from earlier smoke test it was comma-separated with 4 columns: timestamp, user, redteam_computer, computer
    # But we saw it as: timestamp, user, redteam_computer, computer (tab separated? The smoke test showed spaces but likely tab.)
    # We'll try to read with comma first, then tab.
    try:
        redteam_df = pd.read_csv(REDTEAM_FILE, sep=',')
        if redteam_df.shape[1] == 1:
            # try tab
            redteam_df = pd.read_csv(REDTEAM_FILE, sep='\t')
    except Exception as e:
        print(f"Error reading redteam file with auto delimiter: {e}")
        # Try to infer
        redteam_df = pd.read_csv(REDTEAM_FILE, sep=None, engine='python')

    print(f"Redteam data shape: {redteam_df.shape}")
    print(f"Redteam columns: {list(redteam_df.columns)}")

    # We need to map redteam events to user-days.
    # Expect columns: timestamp, user, redteam_computer, computer (based on earlier smoke test)
    # Rename to standard names.
    # We'll create a column 'date' from timestamp (date part).
    # We'll create a column 'user' as is.
    # Then we can merge with features_df on user and date.

    # Expect column names: maybe 'timestamp', 'user', 'redteam_computer', 'computer'
    # Let's standardize.
    # We'll try to infer: if columns contain 'timestamp' and 'user' etc.
    # We'll rename columns to lower case and replace spaces with underscore.
    redteam_df.columns = [col.strip().lower().replace(' ', '_') for col in redteam_df.columns]
    print(f"Redteam columns after cleaning: {list(redteam_df.columns)}")

    # Identify timestamp column and user column
    timestamp_col = None
    user_col = None
    for col in redteam_df.columns:
        if 'timestamp' in col:
            timestamp_col = col
        if 'user' in col and 'redteam' not in col:  # avoid redteam_computer etc.
            user_col = col
    if timestamp_col is None:
        # fallback: first column
        timestamp_col = redteam_df.columns[0]
    if user_col is None:
        # fallback: second column
        user_col = redteam_df.columns[1] if len(redteam_df.columns) > 1 else redteam_df.columns[0]

    print(f"Using timestamp column: '{timestamp_col}'")
    print(f"Using user column: '{user_col}'")

    # Convert timestamp to datetime and extract date
    redteam_df['timestamp_dt'] = pd.to_datetime(redteam_df[timestamp_col], errors='coerce')
    redteam_df = redteam_df.dropna(subset=['timestamp_dt'])
    redteam_df['date'] = redteam_df['timestamp_dt'].dt.date

    # Now we have redteam_df with columns: user_col, date, and others.
    # We'll create a flag: redteam_event = 1 for each user-day that has at least one redteam event.
    redteam_user_day = redteam_df[[user_col, 'date']].drop_duplicates()
    redteam_user_day['redteam_event'] = 1

    # Merge with df to add ground truth
    df = df.merge(redteam_user_day, left_on=['src_user', 'date'], right_on=[user_col, 'date'], how='left')
    df['redteam_event'] = df['redteam_event'].fillna(0).astype(int)

    print(f"Number of redteam events (rows): {len(redteam_df):,}")
    print(f"Number of unique redteam user-days: {len(redteam_user_day):,}")
    print(f"Number of user-days in features: {len(df):,}")
    print(f"Number of user-days matched to redteam activity: {df['redteam_event'].sum():,}")

    # Prepare for evaluation: we have predictions.is_anomaly (model output) and ground truth redteam_event.
    y_true = df['redteam_event'].values
    y_pred = df['is_anomaly'].values  # 1 if anomaly predicted, 0 otherwise
    y_scores = df['anomaly_score'].values  # higher means more anomalous

    # Compute metrics
    from sklearn.metrics import precision_score, recall_score, f1_score, roc_auc_score, average_precision_score, confusion_matrix

    try:
        tn, fp, fn, tp = confusion_matrix(y_true, y_pred).ravel()
    except ValueError:
        # if only one class present
        tn = fp = fn = tp = 0
        if len(np.unique(y_true)) == 1:
            if y_true[0] == 0:
                tn = len(y_true)
                fp = fn = tp = 0
            else:
                tp = len(y_true)
                tn = fp = fn = 0

    precision = precision_score(y_true, y_pred, zero_division=0)
    recall = recall_score(y_true, y_pred, zero_division=0)
    f1 = f1_score(y_true, y_pred, zero_division=0)

    try:
        roc_auc = roc_auc_score(y_true, y_scores)
    except ValueError:
        roc_auc = None  # not defined if only one class

    try:
        pr_auc = average_precision_score(y_true, y_scores)
    except ValueError:
        pr_auc = None

    fpr = fp / (fp + tn) if (fp + tn) > 0 else 0.0

    metrics = {
        'redteam_events_count': int(len(redteam_df)),
        'redteam_user_days_count': int(len(redteam_user_day)),
        'user_days_total': int(len(df)),
        'user_days_matched_redteam': int(df['redteam_event'].sum()),
        'true_positive': int(tp),
        'false_positive': int(fp),
        'true_negative': int(tn),
        'false_negative': int(fn),
        'precision': float(precision),
        'recall': float(recall),
        'f1_score': float(f1),
        'roc_auc': float(roc_auc) if roc_auc is not None else None,
        'pr_auc': float(pr_auc) if pr_auc is not None else None,
        'false_positive_rate': float(fpr)
    }

    print("\n=== Evaluation Metrics ===")
    for k, v in metrics.items():
        if v is not None:
            if isinstance(v, float):
                print(f"{k}: {v:.4f}")
            else:
                print(f"{k}: {v}")

    # Save metrics
    with open(EVAL_METRICS_PATH, 'w') as f:
        json.dump(metrics, f, indent=2)
    print(f"\nEvaluation metrics saved to: {EVAL_METRICS_PATH}")

    # === Generate Explanations for Anomalies ===
    print("\n=== Generating Explanations for Anomalies ===")

    # For each anomalous user-day (is_anomaly == 1), we want to explain why.
    # We'll compute deviation from user's historical mean (using the same data, but note: this uses the same data for mean, which is not ideal for production but okay for this evaluation).
    # We'll compute for each feature the z-score: (value - user_mean) / user_std, where user_mean and user_std are computed from the same data (all user-days for that user).
    # Then we can rank features by absolute z-score.

    # Compute per-user mean and std for each feature.
    # We'll group by src_user.
    user_stats = {}
    for feat in feature_cols:
        # Compute mean and std per user, ignoring NaN
        grouped = df.groupby('src_user')[feat]
        mean = grouped.mean()
        std = grouped.std()
        # Replace NaN std with 1 to avoid division by zero (if all values same)
        std = std.fillna(1.0)
        user_stats[feat] = {'mean': mean, 'std': std}

    # For each anomalous row, compute z-scores for each feature.
    explanations = []
    for idx, row in df[df['is_anomaly'] == 1].iterrows():
        user = row['src_user']
        day = row['date']
        anomaly_score = row['anomaly_score']
        risk_score = row['risk_score']

        # Compute z-scores for each feature
        z_scores = {}
        for feat in feature_cols:
            mean_val = user_stats[feat]['mean'].loc[user] if user in user_stats[feat]['mean'].index else 0.0
            std_val = user_stats[feat]['std'].loc[user] if user in user_stats[feat]['std'].index else 1.0
            if std_val == 0:
                std_val = 1.0
            z = (row[feat] - mean_val) / std_val
            z_scores[feat] = abs(z)  # we want magnitude of deviation

        # Sort features by absolute z-score descending
        sorted_features = sorted(z_scores.items(), key=lambda x: x[1], reverse=True)
        top_features = sorted_features[:5]  # top 5

        # Build explanation string
        if len(top_features) == 0:
            explanation = f"User {user} on {day} was flagged as anomalous (anomaly score: {anomaly_score:.3f}, risk score: {risk_score:.1f}) but no strong feature deviations detected."
        else:
            feat_descs = []
            for feat, zval in top_features:
                # Determine direction: higher or lower than mean
                mean_val = user_stats[feat]['mean'].loc[user] if user in user_stats[feat]['mean'].index else 0.0
                val = row[feat]
                if val > mean_val:
                    direction = "higher than"
                elif val < mean_val:
                    direction = "lower than"
                else:
                    direction = "equal to"
                feat_descs.append(f"{feat} ({direction} typical by {zval:.2f} std)")

            if len(feat_descs) == 1:
                feat_str = feat_descs[0]
            elif len(feat_descs) == 2:
                feat_str = f"{feat_descs[0]} and {feat_descs[1]}"
            else:
                feat_str = ", ".join(feat_descs[:-1]) + f", and {feat_descs[-1]}"

            explanation = f"User {user} on {day} was flagged because {feat_str} (anomaly score: {anomaly_score:.3f}, risk score: {risk_score:.1f})."

        explanations.append({
            'src_user': user,
            'date': day,
            'anomaly_score': float(anomaly_score),
            'risk_score': float(risk_score),
            'explanation': explanation,
            'top_features': [f for f, _ in top_features],
            'top_feature_zscores': [float(z) for _, z in top_features]
        })

    explanations_df = pd.DataFrame(explanations)
    print(f"Generated {len(explanations_df)} explanations for anomalous user-days.")

    # Save explanations
    explanations_df.to_parquet(EXPLANATIONS_PATH)
    print(f"Explanations saved to: {EXPLANATIONS_PATH}")

    # Print a few examples
    print("\n=== Example Explanations (first 3) ===")
    for i, row in explanations_df.head(3).iterrows():
        print(f"{i+1}. {row['explanation']}")

    print("\n=== Done ===")

if __name__ == "__main__":
    main()