import React, { useEffect, useState, useCallback } from 'react';
import { Container, Row, Col, Card, Spinner, Alert, Badge, Button, Table } from 'react-bootstrap';
import { format } from 'date-fns';
import { FaSyncAlt, FaChartLine, FaCog, FaPlay, FaExclamationTriangle, FaClock, FaDatabase } from 'react-icons/fa';
import apiService from '../services/api';
import { Navbar } from '../components/layout';
import { StatCard } from '../components/ui';

const ModelsPage = () => {
  const [models, setModels] = useState([]);
  const [currentModel, setCurrentModel] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [training, setTraining] = useState(false);

  const loadModels = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const [modelsResp, currentResp, metricsResp] = await Promise.allSettled([
        apiService.getModels(),
        apiService.getCurrentModelStatus(),
        apiService.getModelMetrics('isolation_forest_model.joblib'),
      ]);

      if (modelsResp.status === 'fulfilled') setModels(modelsResp.value.data.models || []);
      if (currentResp.status === 'fulfilled') setCurrentModel(currentResp.value.data);
      if (metricsResp.status === 'fulfilled') setMetrics(metricsResp.value.data);
    } catch (err) {
      console.error('Failed to load models:', err);
      setError('Failed to load models');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadModels();
  }, [loadModels]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadModels();
  };

  const handleTrain = async () => {
    try {
      setTraining(true);
      await apiService.trainModel({ contamination: 0.1, n_estimators: 100, random_seed: 42 });
      loadModels();
    } catch (err) {
      console.error('Training failed:', err);
      setError('Model training failed');
    } finally {
      setTraining(false);
    }
  };

  if (loading) {
    return (
      <div className="page-container">
        <Navbar />
        <Container fluid className="py-4">
          <Row className="justify-content-center">
            <Col md={8}>
              <div className="text-center py-5">
                <Spinner animation="border" role="status" size="lg" variant="primary" style={{ width: '3rem', height: '3rem' }} />
                <p className="text-secondary mt-3 mb-0">Loading models...</p>
              </div>
            </Col>
          </Row>
        </Container>
      </div>
    );
  }

  if (error) {
    return (
      <div className="page-container">
        <Navbar />
        <Container fluid className="py-4">
          <Alert variant="danger" className="d-flex align-items-center">
            <FaExclamationTriangle className="me-2" /> {error}
          </Alert>
          <Button variant="outline-primary" onClick={handleRefresh}>
            <FaSyncAlt className="me-1" /> Retry
          </Button>
        </Container>
      </div>
    );
  }

  const model = models[0];
  const isTrained = currentModel?.is_trained;
  const lastTraining = currentModel?.loaded_at ? format(new Date(currentModel.loaded_at), 'MMM d, yyyy HH:mm') : 'Never';

  return (
    <div className="page-container">
      <Navbar />

      <Container fluid className="py-4">
        {/* Header */}
        <Row className="mb-4 align-items-center g-3">
          <Col md={8}>
            <div className="d-flex align-items-center gap-2 mb-1">
              <span className="badge bg-primary-subtle text-primary border border-primary-subtle px-2 py-1 fw-bold font-mono" style={{ fontSize: '0.72rem', letterSpacing: '0.06em' }}>
                <FaCog className="me-1" /> MACHINE LEARNING OPS
              </span>
            </div>
            <h1 className="h3 mb-1 fw-bold">Model Governance & Diagnostics</h1>
            <p className="text-secondary mb-0">Isolation Forest anomaly detection • Unsupervised learning for insider threat detection</p>
          </Col>
          <Col md={4} className="mt-3 mt-md-0">
            <div className="d-flex gap-2 justify-content-md-end align-items-center flex-wrap">
              <Button variant="outline-primary" size="sm" onClick={handleRefresh} disabled={refreshing} className="shadow-xs d-flex align-items-center">
                <FaSyncAlt className={`me-1 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
              {!isTrained && (
                <Button variant="primary" size="sm" onClick={handleTrain} disabled={training} className="shadow-xs d-flex align-items-center">
                  <FaPlay className="me-1" />
                  {training ? 'Training...' : 'Train Model'}
                </Button>
              )}
            </div>
          </Col>
        </Row>

        {/* Current Model Status */}
        <Row className="mb-4 g-3">
          <Col xs={12} sm={6} md={3}>
            <StatCard
              title="Model Status"
              value={isTrained ? 'Loaded' : 'Not Loaded'}
              variant={isTrained ? 'risk-low' : 'risk-medium'}
              icon={FaDatabase}
            />
          </Col>
          <Col xs={12} sm={6} md={3}>
            <StatCard
              title="Type"
              value={model?.model_type || 'IsolationForest'}
              variant="primary"
              icon={FaCog}
            />
          </Col>
          <Col xs={12} sm={6} md={3}>
            <StatCard
              title="Features"
              value={model?.feature_count || currentModel?.feature_count || 19}
              variant="default"
              icon={FaChartLine}
            />
          </Col>
          <Col xs={12} sm={6} md={3}>
            <StatCard
              title="Last Updated"
              value={lastTraining}
              variant="default"
              icon={FaClock}
            />
          </Col>
        </Row>

        <Row className="g-3">
          {/* Model Info Card */}
          <Col xl={8} lg={7} className="mb-3 mb-xl-0">
            <Card className="h-100">
              <Card.Header className="d-flex justify-content-between align-items-center">
                <h5 className="mb-0"><FaCog className="me-2" /> Model Information</h5>
                <Badge bg={isTrained ? 'success' : 'warning'} className="fs-6">
                  {isTrained ? 'Active' : 'Inactive'}
                </Badge>
              </Card.Header>
              <Card.Body>
                {model && (
                  <Table className="table table-sm table-borderless mb-0">
                    <tbody>
                      <tr>
                        <td className="text-secondary" style={{ width: '30%' }}>Model ID</td>
                        <td className="font-mono fw-medium">{model.model_id}</td>
                      </tr>
                      <tr>
                        <td className="text-secondary">Model Type</td>
                        <td>{model.model_type}</td>
                      </tr>
                      <tr>
                        <td className="text-secondary">Training Status</td>
                        <td>
                          <Badge bg={model.is_trained ? 'success' : 'warning'} className="fs-6">
                            {model.is_trained ? 'Trained' : 'Not Trained'}
                          </Badge>
                        </td>
                      </tr>
                      <tr>
                        <td className="text-secondary">Features</td>
                        <td className="font-mono">{model.feature_count}</td>
                      </tr>
                      <tr>
                        <td className="text-secondary">Created</td>
                        <td>{model.created_at ? format(new Date(model.created_at), 'MMMM d, yyyy HH:mm') : 'Unknown'}</td>
                      </tr>
                      <tr>
                        <td className="text-secondary">File Path</td>
                        <td className="font-mono small text-truncate-1" style={{ maxWidth: '300px' }}>{model.file_path}</td>
                      </tr>
                    </tbody>
                  </Table>
                )}

                <hr className="my-3" />

                <h6 className="mb-3">Hyperparameters</h6>
                <Row className="g-3">
                  <Col md={4}>
                    <Card className="bg-light border h-100">
                      <Card.Body className="text-center py-3">
                        <div className="h4 mb-1 font-mono text-primary">0.1</div>
                        <div className="text-secondary small">Contamination</div>
                      </Card.Body>
                    </Card>
                  </Col>
                  <Col md={4}>
                    <Card className="bg-light border h-100">
                      <Card.Body className="text-center py-3">
                        <div className="h4 mb-1 font-mono text-primary">100</div>
                        <div className="text-secondary small">Estimators</div>
                      </Card.Body>
                    </Card>
                  </Col>
                  <Col md={4}>
                    <Card className="bg-light border h-100">
                      <Card.Body className="text-center py-3">
                        <div className="h4 mb-1 font-mono text-primary">42</div>
                        <div className="text-secondary small">Random Seed</div>
                      </Card.Body>
                    </Card>
                  </Col>
                </Row>
              </Card.Body>
            </Card>
          </Col>

          {/* Model Performance */}
          <Col xl={4} lg={5}>
            <Card className="h-100">
              <Card.Header>
                <h5 className="mb-0"><FaChartLine className="me-2" /> Performance Metrics</h5>
              </Card.Header>
              <Card.Body>
                {metrics && metrics.precision !== null ? (
                  <>
                    <Row className="g-3 mb-3">
                      <Col xs={6}>
                        <Card className="bg-light border h-100">
                          <Card.Body className="text-center py-3">
                            <div className="h4 mb-1 font-mono text-primary">
                              {metrics.precision ? (metrics.precision * 100).toFixed(2) : 'N/A'}%
                            </div>
                            <div className="text-secondary small">Precision</div>
                          </Card.Body>
                        </Card>
                      </Col>
                      <Col xs={6}>
                        <Card className="bg-light border h-100">
                          <Card.Body className="text-center py-3">
                            <div className="h4 mb-1 font-mono text-success">
                              {metrics.recall ? (metrics.recall * 100).toFixed(2) : 'N/A'}%
                            </div>
                            <div className="text-secondary small">Recall</div>
                          </Card.Body>
                        </Card>
                      </Col>
                      <Col xs={6}>
                        <Card className="bg-light border h-100">
                          <Card.Body className="text-center py-3">
                            <div className="h4 mb-1 font-mono text-warning">
                              {metrics.f1_score ? (metrics.f1_score * 100).toFixed(2) : 'N/A'}%
                            </div>
                            <div className="text-secondary small">F1 Score</div>
                          </Card.Body>
                        </Card>
                      </Col>
                      <Col xs={6}>
                        <Card className="bg-light border h-100">
                          <Card.Body className="text-center py-3">
                            <div className="h4 mb-1 font-mono text-info">
                              {metrics.pr_auc ? (metrics.pr_auc * 100).toFixed(2) : 'N/A'}%
                            </div>
                            <div className="text-secondary small">PR-AUC</div>
                          </Card.Body>
                        </Card>
                      </Col>
                    </Row>

                    <hr className="my-3" />

                    <div className="mb-3">
                      <div className="d-flex justify-content-between small mb-1">
                        <span className="text-secondary">Training Samples</span>
                        <span className="fw-medium font-mono">{metrics.training_samples?.toLocaleString() || 'N/A'}</span>
                      </div>
                      <div className="d-flex justify-content-between small mb-1">
                        <span className="text-secondary">Anomalies Detected</span>
                        <span className="fw-medium font-mono" style={{ color: '#f85149' }}>{metrics.anomalies_detected?.toLocaleString() || 'N/A'}</span>
                      </div>
                      <div className="d-flex justify-content-between small mb-1">
                        <span className="text-secondary">Anomaly Rate</span>
                        <span className="fw-medium font-mono">{metrics.anomaly_percentage?.toFixed(2) || 'N/A'}%</span>
                      </div>
                      <div className="d-flex justify-content-between small mb-1">
                        <span className="text-secondary">Training Time</span>
                        <span className="fw-medium font-mono">{metrics.training_time_seconds?.toFixed(1) || 'N/A'}s</span>
                      </div>
                    </div>

                    {metrics.redteam_evaluation && (
                      <div className="alert alert-info" style={{ background: 'var(--accent-blue-muted)', borderColor: 'var(--accent-blue)', borderRadius: '6px' }}>
                        <h6 className="mb-2"><FaExclamationTriangle className="me-1" /> Red Team Evaluation</h6>
                        <p className="mb-1 small">{metrics.redteam_evaluation.note}</p>
                        <div className="row g-2 small">
                          <div className="col-6">
                            <div className="text-secondary">Red Team Records</div>
                            <div className="fw-medium">{metrics.redteam_evaluation.redteam_records}</div>
                          </div>
                          <div className="col-6">
                            <div className="text-secondary">Overlap</div>
                            <div className="fw-medium">{metrics.redteam_evaluation.overlap}</div>
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                <div className="text-center py-5">
                  <FaChartLine className="mb-3" style={{ fontSize: '3rem', opacity: 0.3, color: 'var(--text-muted)' }} />
                  <p className="text-secondary mb-0">No evaluation metrics available</p>
                  <p className="text-muted small mt-2">Metrics will appear after model evaluation with red team data</p>
                </div>
              )}
              </Card.Body>
            </Card>
          </Col>
        </Row>

        {/* Training History */}
        <Row className="mt-4">
          <Col md={12}>
            <Card>
              <Card.Header className="d-flex justify-content-between align-items-center flex-wrap gap-2">
                <h5 className="mb-0"><FaDatabase className="me-2" /> Training Data Summary (Pre-Filtering Pipeline)</h5>
                <span className="badge bg-light text-secondary border" style={{ fontSize: '0.75rem' }}>
                  Human-user filtered dashboard: 5,300 user-days · 463 anomalies (8.74%)
                </span>
              </Card.Header>
              <Card.Body>
                <Row className="g-3">
                  <Col md={3}>
                    <Card className="bg-light border h-100">
                      <Card.Body className="text-center py-3">
                        <div className="h3 mb-1 font-mono text-primary">
                          {metrics?.training_samples?.toLocaleString() || 'N/A'}
                        </div>
                        <div className="text-secondary small">User-Days Generated</div>
                      </Card.Body>
                    </Card>
                  </Col>
                  <Col md={3}>
                    <Card className="bg-light border h-100">
                      <Card.Body className="text-center py-3">
                        <div className="h3 mb-1 font-mono text-danger">
                          {metrics?.anomalies_detected?.toLocaleString() || 'N/A'}
                        </div>
                        <div className="text-secondary small">Anomalies Detected</div>
                      </Card.Body>
                    </Card>
                  </Col>
                  <Col md={3}>
                    <Card className="bg-light border h-100">
                      <Card.Body className="text-center py-3">
                        <div className="h3 mb-1 font-mono text-warning">
                          {metrics?.anomaly_percentage?.toFixed(2) || 'N/A'}%
                        </div>
                        <div className="text-secondary small">Anomaly Percentage</div>
                      </Card.Body>
                    </Card>
                  </Col>
                  <Col md={3}>
                    <Card className="bg-light border h-100">
                      <Card.Body className="text-center py-3">
                        <div className="h3 mb-1 font-mono text-success">
                          {metrics?.training_time_seconds?.toFixed(1) || 'N/A'}s
                        </div>
                        <div className="text-secondary small">Processing Time</div>
                      </Card.Body>
                    </Card>
                  </Col>
                </Row>
              </Card.Body>
            </Card>
          </Col>
        </Row>
      </Container>
    </div>
  );
};

export default ModelsPage;