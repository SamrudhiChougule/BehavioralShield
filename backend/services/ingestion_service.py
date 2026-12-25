"""
Data ingestion service for BehavioralShield
Handles reading, parsing, and validation of LANL dataset files
"""
import pandas as pd
import numpy as np
import os
import gzip
from typing import Dict, List, Optional, Tuple, Union, Iterator
import logging
from datetime import datetime
import yaml
import json

logger = logging.getLogger(__name__)

class LANLDataIngestor:
    """
    Ingests and parses LANL cybersecurity dataset files.

    Handles the authentication and redteam datasets from the LANL dataset,
    providing configurable parsing and chunked reading capabilities.
    """

    def __init__(self,
                 data_root_path: str = "./data",
                 lanl_data_root: Optional[str] = None,
                 chunk_size: int = 10000):
        """
        Initialize LANL data ingestor.

        Args:
            data_root_path: Root directory for project data files
            lanl_data_root: Root directory for LANL dataset (external HDD)
            chunk_size: Number of rows to read at a time for chunked processing
        """
        self.data_root_path = data_root_path
        self.lanl_data_root = lanl_data_root or os.getenv("LANL_DATA_ROOT", "")
        self.chunk_size = chunk_size

        # Expected column names for LANL datasets (in order)
        self.auth_column_names = [
            'timestamp',
            'src_user',
            'dst_user',
            'src_computer',
            'dst_computer',
            'auth_type',
            'logon_type',
            'auth_orientation',
            'success'
        ]

        self.redteam_column_names = [
            'timestamp',
            'user',
            'redteam_computer',
            'computer'
        ]

        # Data quality tracking
        self.ingestion_stats = {
            'files_processed': 0,
            'total_rows_read': 0,
            'rows_after_cleaning': 0,
            'errors_encountered': 0
        }

    def _get_filepath(self, filename: str, use_lanl_root: bool = False) -> str:
        """
        Get the full filepath for a given filename.

        Args:
            filename: Name of the file
            use_lanl_root: Whether to use LANL_DATA_ROOT instead of DATA_ROOT_PATH

        Returns:
            Full filepath string
        """
        if use_lanl_root and self.lanl_data_root:
            return os.path.join(self.lanl_data_root, filename)
        else:
            return os.path.join(self.data_root_path, filename)

    def ingest_auth_data(self,
                        filename: str = "auth.txt.gz",
                        apply_mapping: bool = True,
                        chunked: bool = True,
                        use_lanl_root: bool = True) -> Union[pd.DataFrame, Iterator[pd.DataFrame]]:
        """
        Ingest LANL authentication data.

        Args:
            filename: Name of the authentication file (default: auth.txt.gz for LANL)
            apply_mapping: Whether to apply column name mapping (kept for compatibility)
            chunked: Whether to return chunked iterator or full DataFrame
            use_lanl_root: Whether to read from LANL_DATA_ROOT instead of project data directory

        Returns:
            DataFrame or iterator of DataFrames containing authentication data
        """
        filepath = self._get_filepath(filename, use_lanl_root)

        if not os.path.exists(filepath):
            # Try without .gz extension if not found
            if filename.endswith('.gz'):
                filepath_no_gz = filepath[:-3]
                if os.path.exists(filepath_no_gz):
                    filepath = filepath_no_gz
                    logger.info(f"Using uncompressed file: {filepath_no_gz}")
                else:
                    raise FileNotFoundError(f"Authentication file not found: {filename}")
            else:
                raise FileNotFoundError(f"Authentication file not found: {filename}")

        logger.info(f"Ingesting authentication data from {filepath}")

        # Determine if file is gzipped
        is_gzipped = filepath.endswith('.gz')

        # Read file in chunks if requested
        if chunked:
            return self._chunked_read_csv(
                filepath,
                is_gzipped=is_gzipped,
                use_auth_mapping=True
            )
        else:
            return self._read_csv_file(
                filepath,
                is_gzipped=is_gzipped,
                use_auth_mapping=True
            )

    def ingest_redteam_data(self,
                           filename: str = "redteam.txt.gz",
                           apply_mapping: bool = True,
                           chunked: bool = True,
                           use_lanl_root: bool = True) -> Union[pd.DataFrame, Iterator[pd.DataFrame]]:
        """
        Ingest LANL redteam data.

        Args:
            filename: Name of the redteam file (default: redteam.txt.gz for LANL)
            apply_mapping: Whether to apply column name mapping (kept for compatibility)
            chunked: Whether to return chunked iterator or full DataFrame
            use_lanl_root: Whether to read from LANL_DATA_ROOT instead of project data directory

        Returns:
            DataFrame or iterator of DataFrames containing redteam data
        """
        filepath = self._get_filepath(filename, use_lanl_root)

        if not os.path.exists(filepath):
            # Try without .gz extension if not found
            if filename.endswith('.gz'):
                filepath_no_gz = filepath[:-3]
                if os.path.exists(filepath_no_gz):
                    filepath = filepath_no_gz
                    logger.info(f"Using uncompressed file: {filepath_no_gz}")
                else:
                    raise FileNotFoundError(f"Redteam file not found: {filename}")
            else:
                raise FileNotFoundError(f"Redteam file not found: {filename}")

        logger.info(f"Ingesting redteam data from {filepath}")

        # Determine if file is gzipped
        is_gzipped = filepath.endswith('.gz')

        # Read file in chunks if requested
        if chunked:
            return self._chunked_read_csv(
                filepath,
                is_gzipped=is_gzipped,
                use_auth_mapping=False
            )
        else:
            return self._read_csv_file(
                filepath,
                is_gzipped=is_gzipped,
                use_auth_mapping=False
            )

    def _chunked_read_csv(self,
                         filepath: str,
                         is_gzipped: bool = False,
                         use_auth_mapping: bool = True) -> Iterator[pd.DataFrame]:
        """
        Read CSV file in chunks.

        Args:
            filepath: Path to the CSV file
            is_gzipped: Whether the file is gzipped
            use_auth_mapping: Whether to use auth column names (True) or redteam column names (False)

        Yields:
            Chunks of the DataFrame
        """
        open_func = gzip.open if is_gzipped else open
        mode = 'rt' if is_gzipped else 'r'

        # Select appropriate column names
        column_names = self.auth_column_names if use_auth_mapping else self.redteam_column_names
        expected_columns = len(column_names)

        # Read chunks
        chunk_data = []
        chunk_count = 0

        try:
            with open_func(filepath, mode) as f:
                # Reset file pointer to beginning
                f.seek(0)

                # Read chunks

                for line_num, line in enumerate(f):
                    try:
                        line = line.strip()
                        if not line:
                            continue

                        values = line.split(',')

                        # Handle mismatched columns
                        if len(values) != expected_columns:
                            logger.warning(f"Line {line_num+1}: Column mismatch "
                                         f"({len(values)} vs {expected_columns}), skipping")
                            self.ingestion_stats['errors_encountered'] += 1
                            continue

                        # Create row dictionary
                        row = dict(zip(column_names, values))
                        chunk_data.append(row)

                        # Yield chunk when full
                        if len(chunk_data) >= self.chunk_size:
                            chunk_df = pd.DataFrame(chunk_data)
                            chunk_df = self._clean_dataframe(chunk_df)
                            self.ingestion_stats['total_rows_read'] += len(chunk_df)
                            yield chunk_df
                            chunk_data = []
                            chunk_count += 1

                    except Exception as e:
                        logger.warning(f"Error parsing line {line_num+1}: {e}")
                        self.ingestion_stats['errors_encountered'] += 1
                        continue

                # Yield remaining data
                if chunk_data:
                    chunk_df = pd.DataFrame(chunk_data)
                    chunk_df = self._clean_dataframe(chunk_df)
                    self.ingestion_stats['total_rows_read'] += len(chunk_df)
                    yield chunk_df

        except Exception as e:
            logger.error(f"Error reading file {filepath}: {e}")
            raise
        finally:
            logger.info(f"Finished reading {filepath}: {chunk_count + (1 if chunk_data else 0)} chunks")
            self.ingestion_stats['files_processed'] += 1

    def _read_csv_file(self,
                      filepath: str,
                      is_gzipped: bool = False,
                      use_auth_mapping: bool = True) -> pd.DataFrame:
        """
        Read entire CSV file into memory.

        Args:
            filepath: Path to the CSV file
            is_gzipped: Whether the file is gzipped
            use_auth_mapping: Whether to use auth column names (True) or redteam column names (False)

        Returns:
            DataFrame containing the file data
        """
        open_func = gzip.open if is_gzipped else open
        mode = 'rt' if is_gzipped else 'r'

        # Select appropriate column names
        column_names = self.auth_column_names if use_auth_mapping else self.redteam_column_names
        expected_columns = len(column_names)

        data_rows = []

        try:
            with open_func(filepath, mode) as f:
                # Reset to beginning
                f.seek(0)

                # Read data rows
                for line_num, line in enumerate(f):
                    try:
                        line = line.strip()
                        if not line:
                            continue

                        values = line.split(',')

                        # Handle mismatched columns
                        if len(values) != expected_columns:
                            logger.warning(f"Line {line_num+1}: Column mismatch "
                                         f"({len(values)} vs {expected_columns}), skipping")
                            self.ingestion_stats['errors_encountered'] += 1
                            continue

                        # Create row dictionary
                        row = dict(zip(column_names, values))
                        data_rows.append(row)

                    except Exception as e:
                        logger.warning(f"Error parsing line {line_num+1}: {e}")
                        self.ingestion_stats['errors_encountered'] += 1
                        continue

        except Exception as e:
            logger.error(f"Error reading file {filepath}: {e}")
            raise

        # Create DataFrame
        df = pd.DataFrame(data_rows)
        df = self._clean_dataframe(df)
        self.ingestion_stats['total_rows_read'] = len(df)
        self.ingestion_stats['files_processed'] += 1

        logger.info(f"Read {len(df)} rows from {filepath}")
        return df

    def _clean_dataframe(self, df: pd.DataFrame) -> pd.DataFrame:
        """
        Clean and preprocess DataFrame.

        Args:
            df: Raw DataFrame

        Returns:
            Cleaned DataFrame
        """
        if df.empty:
            return df

        # Remove completely empty rows
        df = df.dropna(how='all')

        # Convert timestamp columns if present
        # LANL dataset uses day numbers (1, 2, 3...) NOT Unix timestamps
        # Keep as numeric day numbers; conversion to actual dates happens in feature engineering
        timestamp_cols = [col for col in df.columns if 'time' in col.lower()]
        for col in timestamp_cols:
            try:
                # Parse as numeric day numbers (LANL format)
                df[col] = pd.to_numeric(df[col], errors='coerce')
            except Exception as e:
                logger.warning(f"Could not convert {col} to numeric: {e}")

        # Convert numeric columns where appropriate
        for col in df.columns:
            if df[col].dtype == 'object':
                # Try to convert to numeric
                try:
                    df[col] = pd.to_numeric(df[col], errors='ignore')
                except:
                    pass  # Keep as string if conversion fails

        # Remove duplicate rows
        initial_len = len(df)
        df = df.drop_duplicates()
        if len(df) < initial_len:
            logger.info(f"Removed {initial_len - len(df)} duplicate rows")

        self.ingestion_stats['rows_after_cleaning'] = len(df)
        return df

    def get_ingestion_stats(self) -> Dict:
        """
        Get data ingestion statistics.

        Returns:
            Dictionary with ingestion statistics
        """
        return self.ingestion_stats.copy()

    def reset_ingestion_stats(self):
        """Reset ingestion statistics."""
        self.ingestion_stats = {
            'files_processed': 0,
            'total_rows_read': 0,
            'rows_after_cleaning': 0,
            'errors_encountered': 0
        }

    def validate_data_schema(self, df: pd.DataFrame, data_type: str = "auth") -> Tuple[bool, List[str]]:
        """
        Validate that DataFrame has expected schema.

        Args:
            df: DataFrame to validate
            data_type: Type of data ("auth" or "redteam")

        Returns:
            Tuple of (is_valid, list_of_issues)
        """
        issues = []

        if df.empty:
            issues.append("DataFrame is empty")
            return False, issues

        # Expected columns based on data type
        if data_type == "auth":
            expected_cols = self.auth_column_names
        elif data_type == "redteam":
            expected_cols = self.redteam_column_names
        else:
            issues.append(f"Unknown data type: {data_type}")
            return False, issues

        # Check for expected columns
        missing_cols = [col for col in expected_cols if col not in df.columns]
        if missing_cols:
            issues.append(f"Missing expected columns: {missing_cols}")

        # Check for null values in critical columns
        critical_cols = [col for col in expected_cols if col in df.columns]
        for col in critical_cols:
            null_count = df[col].isnull().sum()
            if null_count > 0:
                issues.append(f"Column '{col}' has {null_count} null values")

        is_valid = len(issues) == 0
        return is_valid, issues


# Factory function
def create_lanl_ingestor(data_root_path: str = "./data",
                        lanl_data_root: Optional[str] = None,
                        chunk_size: int = 10000) -> LANLDataIngestor:
    """
    Create a LANL data ingestor.

    Args:
        data_root_path: Root directory for project data files
        lanl_data_root: Root directory for LANL dataset (external HDD)
        chunk_size: Chunk size for reading large files

    Returns:
        LANLDataIngestor instance
    """
    return LANLDataIngestor(data_root_path=data_root_path,
                           lanl_data_root=lanl_data_root,
                           chunk_size=chunk_size)


# Smoke test functions for verifying LANL dataset connection
def smoke_test_lanl_connection() -> Dict:
    """
    Perform a smoke test on the LANL dataset connection.

    Reads a small sample from both auth.txt.gz and redteam.txt.gz
    to verify connectivity and basic schema without loading full dataset.

    Returns:
        Dictionary with smoke test results
    """
    logger.info("Starting LANL dataset smoke test...")

    results = {
        'auth': {},
        'redteam': {},
        'connection_status': 'unknown',
        'errors': []
    }

    try:
        # Create ingestor pointing to LANL_DATA_ROOT
        lanl_data_root = os.getenv("LANL_DATA_ROOT")
        if not lanl_data_root:
            results['errors'].append("LANL_DATA_ROOT environment variable not set")
            results['connection_status'] = 'failed'
            return results

        ingestor = create_lanl_ingestor(lanl_data_root=lanl_data_root, chunk_size=10000)

        # Test auth data
        try:
            logger.info("Testing auth data connection...")
            auth_chunks = ingestor.ingest_auth_data(
                filename="auth.txt.gz",
                chunked=True,
                use_lanl_root=True
            )

            # Get first chunk only
            first_chunk = None
            row_count = 0

            for chunk in auth_chunks:
                if chunk is not None and not chunk.empty:
                    first_chunk = chunk
                    row_count = len(chunk)
                    break  # Only take first chunk for smoke test

            if first_chunk is not None:
                # Validate schema
                is_valid, issues = ingestor.validate_data_schema(first_chunk, "auth")

                # Get sample raw timestamp values BEFORE cleaning for debugging
                raw_timestamps_sample = []
                if 'timestamp' in first_chunk.columns and len(first_chunk) > 0:
                    raw_timestamps_sample = first_chunk['timestamp'].head(5).tolist()

                results['auth'] = {
                    'rows_sampled': row_count,
                    'columns': list(first_chunk.columns),
                    'column_count': len(first_chunk.columns),
                    'schema_valid': is_valid,
                    'schema_issues': issues,
                    'sample_data': {
                        'first_row': first_chunk.iloc[0].to_dict() if len(first_chunk) > 0 else None,
                        'last_row': first_chunk.iloc[-1].to_dict() if len(first_chunk) > 0 else None
                    },
                    'raw_timestamp_sample': raw_timestamps_sample,
                    'timestamp_range': {}
                }

                # Add timestamp range if column exists
                if 'timestamp' in first_chunk.columns:
                    try:
                        timestamps = pd.to_datetime(first_chunk['timestamp'], errors='coerce')
                        valid_timestamps = timestamps.dropna()
                        if len(valid_timestamps) > 0:
                            results['auth']['timestamp_range'] = {
                                'min': valid_timestamps.min().isoformat(),
                                'max': valid_timestamps.max().isoformat()
                            }
                    except Exception as e:
                        results['auth']['timestamp_range'] = {'error': str(e)}

                logger.info(f"Auth smoke test successful: {row_count} rows sampled")
            else:
                results['errors'].append("No data read from auth.txt.gz")
                results['auth']['error'] = "No data read"

        except Exception as e:
            logger.error(f"Auth smoke test failed: {e}")
            results['errors'].append(f"Auth connection failed: {str(e)}")
            results['auth']['error'] = str(e)

        # Test redteam data
        try:
            logger.info("Testing redteam data connection...")
            redteam_chunks = ingestor.ingest_redteam_data(
                filename="redteam.txt.gz",
                chunked=True,
                use_lanl_root=True
            )

            # Get first chunk only
            first_chunk = None
            row_count = 0

            for chunk in redteam_chunks:
                if chunk is not None and not chunk.empty:
                    first_chunk = chunk
                    row_count = len(chunk)
                    break  # Only take first chunk for smoke test

            if first_chunk is not None:
                # Validate schema
                is_valid, issues = ingestor.validate_data_schema(first_chunk, "redteam")

                # Get sample raw timestamp values BEFORE cleaning for debugging
                raw_timestamps_sample = []
                if 'timestamp' in first_chunk.columns and len(first_chunk) > 0:
                    raw_timestamps_sample = first_chunk['timestamp'].head(5).tolist()

                results['redteam'] = {
                    'rows_sampled': row_count,
                    'columns': list(first_chunk.columns),
                    'column_count': len(first_chunk.columns),
                    'schema_valid': is_valid,
                    'schema_issues': issues,
                    'sample_data': {
                        'first_row': first_chunk.iloc[0].to_dict() if len(first_chunk) > 0 else None,
                        'last_row': first_chunk.iloc[-1].to_dict() if len(first_chunk) > 0 else None
                    },
                    'raw_timestamp_sample': raw_timestamps_sample,
                    'timestamp_range': {}
                }

                # Add timestamp range if column exists
                if 'timestamp' in first_chunk.columns:
                    try:
                        timestamps = pd.to_datetime(first_chunk['timestamp'], errors='coerce')
                        valid_timestamps = timestamps.dropna()
                        if len(valid_timestamps) > 0:
                            results['redteam']['timestamp_range'] = {
                                'min': valid_timestamps.min().isoformat(),
                                'max': valid_timestamps.max().isoformat()
                            }
                    except Exception as e:
                        results['redteam']['timestamp_range'] = {'error': str(e)}

                logger.info(f"Redteam smoke test successful: {row_count} rows sampled")
            else:
                results['errors'].append("No data read from redteam.txt.gz")
                results['redteam']['error'] = "No data read"

        except Exception as e:
            logger.error(f"Redteam smoke test failed: {e}")
            results['errors'].append(f"Redteam connection failed: {str(e)}")
            results['redteam']['error'] = str(e)

        # Determine overall connection status
        if len(results['errors']) == 0:
            results['connection_status'] = 'success'
        elif results['auth'].get('schema_valid', False) and results['redteam'].get('schema_valid', False):
            results['connection_status'] = 'partial_success'  # Schema valid but may have other issues
        else:
            results['connection_status'] = 'failed'

        logger.info(f"LANL smoke test completed with status: {results['connection_status']}")
        return results

    except Exception as e:
        logger.error(f"LANL smoke test failed with exception: {e}")
        results['errors'].append(f"Smoke test failed: {str(e)}")
        results['connection_status'] = 'failed'
        return results


if __name__ == "__main__":
    # Run smoke test if executed directly
    import sys
    logging.basicConfig(level=logging.INFO)

    results = smoke_test_lanl_connection()

    print("\n" + "="*60)
    print("LANL DATASET SMOKE TEST RESULTS")
    print("="*60)
    print(f"Connection Status: {results['connection_status']}")

    if results['errors']:
        print("\nErrors:")
        for error in results['errors']:
            print(f"  - {error}")

    print("\nAuth Data:")
    if 'error' not in results['auth']:
        print(f"  Rows Sampled: {results['auth'].get('rows_sampled', 0):,}")
        print(f"  Columns: {results['auth'].get('column_count', 0)}")
        print(f"  Schema Valid: {'YES' if results['auth'].get('schema_valid', False) else 'NO'}")
        if not results['auth'].get('schema_valid', True):
            print(f"  Schema Issues: {results['auth'].get('schema_issues', [])}")
        if results['auth'].get('raw_timestamp_sample'):
            print(f"  Raw Timestamp Sample (first 5): {results['auth']['raw_timestamp_sample']}")
        if results['auth'].get('timestamp_range'):
            tr = results['auth']['timestamp_range']
            if 'error' not in tr:
                print(f"  Timestamp Range: {tr.get('min', 'N/A')} to {tr.get('max', 'N/A')}")
            elif 'error' in tr:
                print(f"  Timestamp Error: {tr['error']}")
    else:
        print(f"  Error: {results['auth']['error']}")

    print("\nRedteam Data:")
    if 'error' not in results['redteam']:
        print(f"  Rows Sampled: {results['redteam'].get('rows_sampled', 0):,}")
        print(f"  Columns: {results['redteam'].get('column_count', 0)}")
        print(f"  Schema Valid: {'YES' if results['redteam'].get('schema_valid', False) else 'NO'}")
        if not results['redteam'].get('schema_valid', True):
            print(f"  Schema Issues: {results['redteam'].get('schema_issues', [])}")
        if results['redteam'].get('raw_timestamp_sample'):
            print(f"  Raw Timestamp Sample (first 5): {results['redteam']['raw_timestamp_sample']}")
        if results['redteam'].get('timestamp_range'):
            tr = results['redteam']['timestamp_range']
            if 'error' not in tr:
                print(f"  Timestamp Range: {tr.get('min', 'N/A')} to {tr.get('max', 'N/A')}")
            elif 'error' in tr:
                print(f"  Timestamp Error: {tr['error']}")
    else:
        print(f"  Error: {results['redteam']['error']}")

    print("="*60)

    # Exit with appropriate code - ONLY SUCCESS if BOTH connection AND schema are valid
    if results['connection_status'] == 'success' and \
       results['auth'].get('schema_valid', False) and \
       results['redteam'].get('schema_valid', False):
        sys.exit(0)
    else:
        sys.exit(1)