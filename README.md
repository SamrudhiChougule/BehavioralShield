# BehavioralShield: Explainable Temporal UEBA for Insider-Threat Detection

**BehavioralShield** is a full-stack User and Entity Behavior Analytics (UEBA) platform that detects anomalous insider authentication behavior from enterprise authentication logs using temporal user-day profiling, Isolation Forest anomaly detection, risk scoring, and statistical deviation-based explainability.

---

## Table of Contents

1. [Overview & Problem Statement](#overview--problem-statement)
2. [Key Contributions](#key-contributions)
3. [System Architecture](#system-architecture)
4. [Methodology](#methodology)
5. [Dataset & Observed Results](#dataset--observed-results)
6. [Dashboard Screenshots](#dashboard-screenshots)
7. [Technology Stack](#technology-stack)
8. [Project Structure](#project-structure)
9. [Installation & Quick Start](#installation--quick-start)
10. [Dataset Setup & Artifact Generation](#dataset-setup--artifact-generation)
11. [Testing](#testing)
12. [Limitations & Future Scope](#limitations--future-scope)
13. [Documentation](#documentation)

---

## Overview & Problem Statement

Traditional perimeter defenses (firewalls, signature-based IDS/AV) are designed to block external attackers, leaving organizations vulnerable to **insider threats**—malicious or compromised accounts that already possess valid credentials.

BehavioralShield addresses this challenge by modeling **per-user, per-day authentication behavior** rather than inspecting isolated login events in a vacuum. By aggregating authentication activity into daily behavioral profiles and measuring deviations over time, the system identifies unusual access patterns and explains *why* a user-day was flagged in plain English.

---

## Key Contributions

- **Human-User Filtering:** Filters out computer accounts (`C100$@DOM1`, `*@C####`), service accounts (`SYSTEM@*`, `LOCAL SERVICE@*`, `NETWORK SERVICE@*`), and anonymous logons (`ANONYMOUS LOGON@*`, `*@?`) so analysis focuses on human insider behavior.
- **Temporal User-Day Aggregation:** Transforms raw authentication events into daily behavioral feature vectors (`user-day` records) capturing volume, authentication success/failure ratios, host/user uniqueness, and off-hours activity.
- **Unsupervised Anomaly Detection:** Uses **Isolation Forest** (`n_estimators=100`, `contamination=0.1`, `random_state=42`) with standardized features to detect rare, multi-dimensional behavioral outliers without requiring labeled attack data.
- **Explainable Risk Scoring:** Ranks per-feature z-score deviations against user/global baselines and generates human-readable explanations alongside a `0–100` risk score (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`).
- **Full-Stack Security Operations Dashboard:** Interactive React 18 frontend backed by a FastAPI REST API serving 6 dedicated views: **Dashboard**, **Users**, **User Details**, **Anomalies**, **Explanations**, and **Models**.

---

## System Architecture

```text
┌──────────────────────────────────────────────────────────────────────────┐
│                        LANL Dataset (auth.txt.gz)                        │
└────────────────────────────────────┬─────────────────────────────────────┘
                                     │
                                     ▼
┌──────────────────────────────────────────────────────────────────────────┐
│                     Offline Processing & ML Pipeline                     │
│  scripts/run_pipeline.py                                                 │
│   1. Chunked Ingestion (backend/services/ingestion_service.py)           │
│   2. Human-User Filtering & User-Day Feature Engineering                 │
│   3. StandardScaler + IsolationForest Training & Inference               │
│   4. Risk Scoring (0–100) & Artifact Export (.parquet, .joblib, .json)   │
└────────────────────────────────────┬─────────────────────────────────────┘
                                     │
                                     ▼
┌──────────────────────────────────────────────────────────────────────────┐
│                       FastAPI Backend (Port 8001)                        │
│  backend/api/main.py  +  backend/api/data_loader.py (in-memory cache)    │
│   ├── /api/health          ├── /api/dashboard                            │
│   ├── /api/users           ├── /api/anomalies                            │
│   ├── /api/explanations    └── /api/models                               │
└────────────────────────────────────┬─────────────────────────────────────┘
                                     │ HTTP / JSON (REST)
                                     ▼
┌──────────────────────────────────────────────────────────────────────────┐
│                       React 18 Frontend (Port 3000)                      │
│  Dashboard │ Users │ User Details │ Anomalies │ Explanations │ Models    │
└──────────────────────────────────────────────────────────────────────────┘
```

---

## Methodology

1. **Chunked Log Ingestion:** Streams compressed LANL authentication logs (`auth.txt.gz`) in configurable chunks (`CHUNK_SIZE=10000`) and converts Unix timestamps to calendar dates and hours.
2. **Human-Account Filtering:** Excludes machine/service/anonymous accounts using deterministic regex and prefix rules in `backend/api/data_loader.py`.
3. **User-Day Feature Engineering (`backend/core/feature_engineering/user_day_features.py`):** Aggregates events per `(src_user, date)` into behavioral features including:
   - `auth_count`, `successful_auth_count`, `failed_auth_count`, `success_ratio`
   - `unique_source_computers`, `unique_destination_computers`, `unique_destination_users`
   - `off_hours_count`, `first_activity_hour`, `last_activity_hour`
4. **Anomaly Detection (`backend/models/isolation_forest.py`):** Scales features with `StandardScaler` and trains `IsolationForest` to isolate outliers via average tree path length.
5. **Risk Classification:** Maps anomaly scores to a `0–100` risk score with thresholds:
   - **LOW:** `< 30`
   - **MEDIUM:** `30 – 59.9`
   - **HIGH:** `60 – 79.9`
   - **CRITICAL:** `>= 80`
6. **Explainability (`backend/api/routes/explanations.py` & `anomalies.py`):** Computes per-feature z-scores `z = (value - baseline_mean) / baseline_std` to rank the top contributing behavioral deviations and build natural-language analyst summaries.

---

## Dataset & Observed Results

### Dataset Source
BehavioralShield is evaluated on the **Los Alamos National Laboratory (LANL) Comprehensive, Multi-Source Cyber-Security Events** dataset (`auth.txt.gz` and `redteam.txt.gz`).
- Official dataset page: [LANL Cyber Security Data](https://csr.lanl.gov/data/cyber1/)

### Genuine Pipeline Output (Filtered Human Users)
From the processed LANL subset (`200,000` raw authentication events):

| Metric | Observed Value |
|---|---|
| **Monitored Human Users** | `385` |
| **User-Day Behavioral Records** | `5,300` |
| **Flagged Anomalous User-Days** | `463` (~8.74%) |
| **User Risk Distribution (Avg. Risk)** | `362 LOW` · `18 MEDIUM` · `5 HIGH` · `0 CRITICAL` |

> **Evaluation Note:** Because Isolation Forest is unsupervised and the processed subset lacks complete ground-truth labels for every user-day, BehavioralShield does **not** report fabricated precision/recall/F1 scores.

---

## Dashboard Screenshots

### 1. Security Operations Dashboard
![BehavioralShield Dashboard](docs/screenshots/dashboard.png)

### 2. Anomaly Trend & Risk Distribution
![Anomaly Trend and Risk Distribution](docs/screenshots/dashboard_charts.png)

### 3. User Identity & Entity Directory
![User Directory](docs/screenshots/users.png)

### 4. User Behavioral Profile
![User Profile Details](docs/screenshots/user_details.png)

### 5. Anomaly Detection & Incident Queue
![Anomalies Queue](docs/screenshots/anomalies.png)

### 6. Explainable AI — Feature Contribution & Z-Score Breakdown
![Behavioral Explanation](docs/screenshots/explanations.png)

### 7. Model Governance & Diagnostics
![Model Diagnostics](docs/screenshots/models.png)

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Backend & API** | Python 3.10+, FastAPI, Uvicorn, Pydantic, python-dotenv, PyYAML |
| **Data & ML** | Pandas, PyArrow (Parquet), NumPy, scikit-learn (IsolationForest, StandardScaler), SciPy, Joblib |
| **Frontend** | React 18, React Router 6, React Bootstrap 2, Bootstrap 5, Chart.js 4, Axios, React Icons, date-fns |
| **Testing & Quality** | pytest, pytest-cov, httpx, ruff |

---

## Project Structure

```text
insider-threat-ueba/
├── backend/
│   ├── api/
│   │   ├── main.py                  # FastAPI entry point & CORS setup
│   │   ├── data_loader.py           # Lazy-loaded Parquet/JSON cache & human-user filter
│   │   └── routes/                  # health, dashboard, users, anomalies, explanations, models
│   ├── core/
│   │   ├── behavioral_baseline/     # Rolling user baseline & z-score deviation engine
│   │   ├── explainability/          # Feature deviation explanation engine
│   │   ├── feature_engineering/     # User-day behavioral feature extraction
│   │   └── scoring/                 # Risk score normalization & classification
│   ├── models/
│   │   └── isolation_forest.py      # Isolation Forest wrapper & persistence
│   └── services/                    # Ingestion, processing, and model orchestration
├── frontend/
│   ├── public/                      # Static assets & PWA manifest
│   └── src/
│       ├── components/              # Charts (heatmap, trends, risk dist), navbar, data table
│       ├── pages/                   # Dashboard, Users, UserDetail, Anomalies, Explanations, Models
│       └── services/                # Axios API client & response adapters
├── scripts/
│   ├── run_pipeline.py              # End-to-end LANL ingestion, training & artifact generation
│   ├── run_evaluation_explanation.py# Red-team overlap check & explanation generation
│   └── inspect_artifacts.py         # CLI inspector for generated Parquet/JSON artifacts
├── tests/
│   ├── fixtures/sample_auth_data.csv# Minimal fixture for automated unit tests
│   └── unit/                        # Unit tests for baseline & feature engineering
├── docs/
│   ├── BEHAVIORALSHIELD_COMPLETE_PROJECT_REPORT.md
│   └── screenshots/
├── .env.example                     # Portable environment variable template
├── .gitignore
├── pyproject.toml
├── requirements.txt
└── requirements-dev.txt
```

---

## Installation & Quick Start

### Prerequisites
- **Python 3.10+** (recommended: [uv](https://docs.astral.sh/uv/))
- **Node.js 18+** and **npm**

### 1. Clone & Configure Environment

```bash
git clone <your-repo-url>
cd insider-threat-ueba
cp .env.example .env
```

Edit `.env` to set:
- `LANL_DATA_ROOT`: folder containing your downloaded `auth.txt.gz` (and optionally `redteam.txt.gz`)
- `DATA_ROOT_PATH`: folder where generated artifacts (`features.parquet`, `predictions.parquet`, `isolation_forest_model.joblib`, etc.) are stored (default: `./data`)

### 2. Backend Setup

Using `uv` (recommended):
```bash
uv sync
uv run python backend/api/main.py
```

Or using standard `venv` + `pip`:
```bash
python -m venv .venv
# Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python backend/api/main.py
```

The API will be available at `http://localhost:8001` (Swagger docs at `http://localhost:8001/docs`).

### 3. Frontend Setup

```bash
cd frontend
npm install
npm start
```

The dashboard will open at `http://localhost:3000`.
*(If your backend runs on a non-default URL, create `frontend/.env` with `REACT_APP_API_URL=http://localhost:8001/api`.)*

---

## Dataset Setup & Artifact Generation

BehavioralShield does **not** bundle the LANL dataset or synthetic fallback data. If required artifacts are missing, the API returns HTTP `503` with instructions instead of serving mock numbers.

1. Download `auth.txt.gz` (and `redteam.txt.gz`) from the [LANL Cyber Security Dataset](https://csr.lanl.gov/data/cyber1/) and place them in `LANL_DATA_ROOT` (e.g., `./data/raw`).
2. Run the processing and training pipeline:
   ```bash
   uv run python scripts/run_pipeline.py
   ```
3. *(Optional)* Generate red-team overlap & explanation artifacts:
   ```bash
   uv run python scripts/run_evaluation_explanation.py
   ```
4. *(Optional)* Inspect generated artifacts:
   ```bash
   uv run python scripts/inspect_artifacts.py
   ```

---

## Testing

Install dev dependencies and run the unit test suite:

```bash
uv sync --group dev
uv run pytest tests/ -v
```

Or with `pip`:
```bash
pip install -r requirements-dev.txt
pytest tests/ -v
```

---

## Limitations & Future Scope

### Current Limitations
- **Batch Processing:** Processes historical log chunks rather than real-time streaming events (e.g., Kafka/Syslog).
- **Unsupervised Evaluation:** Limited ground-truth labels in the processed subset prevent reliable supervised precision/recall benchmarking.
- **Statistical Explainability:** Uses z-score feature deviation ranking rather than model-native SHAP values.
- **Subset Scale:** Default pipeline configuration processes `200,000` raw events for workstation feasibility.

### Future Improvements
- Integrate **TreeSHAP** for exact per-tree feature attributions on Isolation Forest predictions.
- Add **peer-group clustering** to compare users against department/role baselines.
- Support **streaming log ingestion** and automated alerting (webhooks/SIEM integration).
- Expand **integration test coverage** for all FastAPI routes.

---

## Documentation

For a deep-dive technical walkthrough covering research context, formulas, all 6 frontend pages, API contracts, and glossary, see [docs/BEHAVIORALSHIELD_COMPLETE_PROJECT_REPORT.md](docs/BEHAVIORALSHIELD_COMPLETE_PROJECT_REPORT.md).
