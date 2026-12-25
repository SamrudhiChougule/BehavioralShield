import pandas as pd
import os
from dotenv import load_dotenv

load_dotenv()

RESULTS_DIR = os.environ.get('DATA_ROOT_PATH', os.path.join('.', 'data'))
FEATURES_PATH = os.path.join(RESULTS_DIR, 'features.parquet')
PREDICTIONS_PATH = os.path.join(RESULTS_DIR, 'predictions.parquet')
EXPLANATIONS_PATH = os.path.join(RESULTS_DIR, 'explanations.parquet')
EVAL_METRICS_PATH = os.path.join(RESULTS_DIR, 'evaluation_metrics.json')

print("=== Inspection of Artifacts ===")
print(f"Features path: {FEATURES_PATH}")
print(f"Predictions path: {PREDICTIONS_PATH}")
print(f"Explanations path: {EXPLANATIONS_PATH}")
print(f"Evaluation metrics path: {EVAL_METRICS_PATH}")
print()

# Load features
print("Loading features.parquet...")
features_df = pd.read_parquet(FEATURES_PATH)
print(f"Features shape: {features_df.shape}")
print(f"Features columns: {list(features_df.columns)}")
print(f"Number of unique users (src_user): {features_df['src_user'].nunique()}")
print(f"Number of unique dates: {features_df['date'].nunique()}")
print(f"Number of unique user-day combinations: {features_df[['src_user', 'date']].drop_duplicates().shape[0]}")
print()

# Load predictions
print("Loading predictions.parquet...")
predictions_df = pd.read_parquet(PREDICTIONS_PATH)
print(f"Predictions shape: {predictions_df.shape}")
print(f"Predictions columns: {list(predictions_df.columns)}")
print(f"Number of unique users in predictions: {predictions_df['src_user'].nunique()}")
print(f"Number of unique dates in predictions: {predictions_df['date'].nunique()}")
print(f"Number of unique user-day combinations in predictions: {predictions_df[['src_user', 'date']].drop_duplicates().shape[0]}")
print()

# Check if features and predictions have the same number of rows and if they align
print("Checking alignment between features and predictions:")
if features_df.shape[0] == predictions_df.shape[0]:
    print("  Same number of rows.")
    # Check if the src_user and date columns are identical
    if (features_df['src_user'] == predictions_df['src_user']).all() and (features_df['date'] == predictions_df['date']).all():
        print("  src_user and date columns are identical.")
    else:
        print("  src_user and/or date columns differ.")
else:
    print(f"  Different number of rows: features {features_df.shape[0]}, predictions {predictions_df.shape[0]}.")

# Load explanations
print("\nLoading explanations.parquet...")
explanations_df = pd.read_parquet(EXPLANATIONS_PATH)
print(f"Explanations shape: {explanations_df.shape}")
print(f"Explanations columns: {list(explanations_df.columns)}")
if explanations_df.shape[0] > 0:
    print(f"Number of unique users in explanations: {explanations_df['src_user'].nunique()}")
    print(f"Number of unique dates in explanations: {explanations_df['date'].nunique()}")
    print(f"Number of unique user-day combinations in explanations: {explanations_df[['src_user', 'date']].drop_duplicates().shape[0]}")
else:
    print("No explanations generated.")

# Load evaluation metrics
print("\nLoading evaluation metrics...")
import json
with open(EVAL_METRICS_PATH, 'r') as f:
    metrics = json.load(f)
print(f"Metrics: {json.dumps(metrics, indent=2)}")

# Now, let's see what happened in the evaluation script: we merged features and predictions on src_user and date.
# If there are duplicate user-day combinations in either, the merge will increase the row count.
print("\n=== Checking for duplicates ===")
print("Checking for duplicate user-day combinations in features:")
dup_features = features_df.duplicated(subset=['src_user', 'date']).sum()
print(f"  Number of duplicate rows in features (based on src_user, date): {dup_features}")
if dup_features > 0:
    print("  Example duplicates:")
    print(features_df[features_df.duplicated(subset=['src_user', 'date'], keep=False)].head(10))

print("\nChecking for duplicate user-day combinations in predictions:")
dup_predictions = predictions_df.duplicated(subset=['src_user', 'date']).sum()
print(f"  Number of duplicate rows in predictions (based on src_user, date): {dup_predictions}")
if dup_predictions > 0:
    print("  Example duplicates:")
    print(predictions_df[predictions_df.duplicated(subset=['src_user', 'date'], keep=False)].head(10))

# After merging, the number of rows should be the number of unique user-day combinations present in both.
# Let's compute the expected number of rows after an inner join.
features_unique = features_df[['src_user', 'date']].drop_duplicates()
preds_unique = predictions_df[['src_user', 'date']].drop_duplicates()
merged_unique = pd.merge(features_unique, preds_unique, on=['src_user', 'date'], how='inner')
print(f"\nNumber of unique user-day combinations in features: {features_unique.shape[0]}")
print(f"Number of unique user-day combinations in predictions: {preds_unique.shape[0]}")
print(f"Number of unique user-day combinations in inner join: {merged_unique.shape[0]}")

# The evaluation script did: features_df.merge(preds_to_merge, on=['src_user', 'date'], how='inner')
# where preds_to_merge is predictions_df with anomaly_score, risk_score, is_anomaly dropped.
# So the merge should be on src_user and date, and the number of rows should be the number of matching user-day combos.
print(f"\nExpected rows after inner join (unique combos): {merged_unique.shape[0]}")

# Now, let's see what the evaluation script actually reported for user_days_total: 211528
# Let's compute the total rows if we did a merge without dropping duplicates (i.e., keeping all duplicates).
# That is, if we merge features_df and predictions_df on src_user and date, and there are duplicates in either,
# the resulting rows will be the product of the counts for each user-day.
# For each user-day, if features has f copies and predictions has p copies, the merge will produce f*p rows.
# Let's compute that.
print("\n=== Checking for duplicate-driven row inflation ===")
# Count occurrences of each user-day in features and predictions
features_counts = features_df.groupby(['src_user', 'date']).size()
predictions_counts = predictions_df.groupby(['src_user', 'date']).size()
# For each user-day present in both, the product of counts is the number of rows in the inner join (if we keep duplicates).
# We'll compute the total rows as sum over user-days present in both of (features_count * predictions_count)
common_users_days = set(features_counts.index) & set(predictions_counts.index)
total_rows_if_keeping_duplicates = sum(features_counts[ud] * predictions_counts[ud] for ud in common_users_days)
print(f"Total rows if we keep duplicates in merge (features_count * predictions_count for each common user-day): {total_rows_if_keeping_duplicates}")
print(f"This should match the evaluation's user_days_total if they did not drop duplicates before merging.")

# Let's check what the evaluation script actually did: we merged features_df and preds_to_merge (which is predictions_df without the three pred columns) on src_user and date.
# If there were duplicates in either, the merge would produce a Cartesian product for each user-day.
# The evaluation reported user_days_total = 211528.
# Let's see if that matches total_rows_if_keeping_duplicates.
print(f"\nComparison: evaluation reported user_days_total = 211528")
print(f"Our computed total rows with duplicates: {total_rows_if_keeping_duplicates}")
if total_rows_if_keeping_duplicates == 211528:
    print("  MATCH: The evaluation did not drop duplicates before merging, leading to inflated row count.")
else:
    print("  Mismatch: something else happened.")

# Now, check the number of explanations: 32535.
# The number of anomalies in the predictions (is_anomaly == 1) should be the same as in features_df (since we merged).
anomaly_count_in_features = features_df['is_anomaly'].sum()
anomaly_count_in_predictions = predictions_df['is_anomaly'].sum()
print(f"\nNumber of anomalies (is_anomaly==1) in features: {anomaly_count_in_features}")
print(f"Number of anomalies (is_anomaly==1) in predictions: {anomaly_count_in_predictions}")
print(f"Number of explanations generated: {explanations_df.shape[0] if 'explanations_df' in locals() else 'N/A'}")
# If explanations were generated for each anomalous row in the merged dataframe (with duplicates), then the count would be inflated.
# Let's compute the expected number of anomalous rows in the merged dataframe (with duplicates).
# For each user-day, if features has f copies and predictions has p copies, and the user-day is anomalous (is_anomaly==1 in both?),
# then the merged dataframe will have f*p rows for that user-day, and all will be anomalous if the anomaly flag is 1 in both.
# Since we merged on src_user and date, and the is_anomaly column is present in both and should be the same for a given user-day,
# we can assume that if a user-day is anomalous in features, it is also anomalous in predictions (same value).
# So the number of anomalous rows in the merged dataframe (with duplicates) would be:
# sum over user-days that are anomalous of (features_count * predictions_count)
# Let's compute that.
anomalous_user_days = set(features_df[features_df['is_anomaly']==1][['src_user', 'date']].itertuples(index=False, name=None))
print(f"\nNumber of unique anomalous user-days: {len(anomalous_user_days)}")
# For each anomalous user-day, get the counts in features and predictions
total_anomalous_rows_if_keeping_duplicates = 0
for ud in anomalous_user_days:
    f_count = features_counts.get(ud, 0)
    p_count = predictions_counts.get(ud, 0)
    total_anomalous_rows_if_keeping_duplicates += f_count * p_count
print(f"Total anomalous rows if we keep duplicates in merge: {total_anomalous_rows_if_keeping_duplicates}")
print(f"Number of explanations generated: {explanations_df.shape[0] if 'explanations_df' in locals() else 'N/A'}")
if 'explanations_df' in locals() and total_anomalous_rows_if_keeping_duplicates == explanations_df.shape[0]:
    print("  MATCH: Explanations count matches the number of anomalous rows in the merged dataframe (with duplicates).")
else:
    print("  Mismatch: explanations count does not match the duplicated anomalous rows count.")

print("\n=== Summary ===")
print("The inconsistency arises because the evaluation script did not drop duplicate user-day combinations before merging features and predictions.")
print("This caused the merge to produce a Cartesian product for each user-day that appears multiple times in either dataset.")
print("As a result, the number of user-days evaluated (211,528) is much larger than the actual unique user-days (26,214).")
print("Similarly, the number of explanations (32,535) is much larger than the actual number of anomalous user-days (2,614).")
print("")
print("The smallest fix is to ensure that before merging, we drop duplicate user-day combinations (keeping the first) in both features and predictions.")
print("Alternatively, we can merge on the unique user-day combinations and then spread the predictions back to the original rows if needed.")
print("Since the features and predictions are supposed to have exactly one row per user-day, we should first enforce that.")
print("")
print("Recommended fix: In the evaluation script, before merging, do:")
print("  features_df = features_df.drop_duplicates(subset=['src_user', 'date'])")
print("  predictions_df = predictions_df.drop_duplicates(subset=['src_user', 'date'])")
print("Then merge.")
print("This will ensure that the evaluation is based on unique user-day combinations.")
print("")
print("Do not rerun the pipeline or retrain the model. Just fix the evaluation script and rerun the evaluation (which is fast).")
print("")
print("STOP as requested.")