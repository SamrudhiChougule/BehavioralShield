import React, { useEffect, useState, useCallback } from 'react';
import { Container, Row, Col, Card, Spinner, Alert, ListGroup, ListGroupItem, Badge, Table, Button } from 'react-bootstrap';
import { Link, useParams } from 'react-router-dom';
import { format } from 'date-fns';
import { FaArrowLeft, FaUserShield, FaShieldAlt, FaChartLine, FaDownload, FaFileAlt, FaExclamationTriangle, FaCheckCircle, FaClock, FaSyncAlt } from 'react-icons/fa';
import apiService from '../services/api';
import { Navbar } from '../components/layout';
import { StatCard } from '../components/ui';

const ExplanationPage = () => {
  const { userId: paramUserId, date: paramDate } = useParams();
  const [explanation, setExplanation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [availableAnomalies, setAvailableAnomalies] = useState([]);
  const [selectedUser, setSelectedUser] = useState(paramUserId || '');
  const [selectedDate, setSelectedDate] = useState(paramDate || '');

  const loadExplanation = useCallback(async (targetUser, targetDate) => {
    try {
      setLoading(true);
      setError(null);

      let u = targetUser !== undefined ? targetUser : paramUserId;
      let d = targetDate !== undefined ? targetDate : paramDate;

      // Fetch list of anomalies for the switcher dropdown in the header
      const anomPromise = apiService.getAnomalies({ limit: 30, days: 0 })
        .then(res => {
          const list = res.data || [];
          setAvailableAnomalies(list);
          return list;
        })
        .catch(() => []);

      // If user is provided, fetch explanation directly for this user
      if (u) {
        const cleanDate = d && !['latest', 'recent', 'null', 'undefined'].includes(String(d).toLowerCase())
          ? (d.includes('T') ? d.split('T')[0] : d)
          : '';
        const resp = await apiService.getExplanation(u, cleanDate);
        setExplanation(resp.data);
        setSelectedUser(resp.data.user_id || u);
        setSelectedDate(resp.data.date ? resp.data.date.split('T')[0] : cleanDate);
        return;
      }

      // If no user is specified, load from top historical anomaly
      const list = await anomPromise;
      if (list.length > 0) {
        u = list[0].user_id;
        d = list[0].date ? list[0].date.split('T')[0] : '';
        setSelectedUser(u);
        setSelectedDate(d);
        const resp = await apiService.getExplanation(u, d);
        setExplanation(resp.data);
      } else {
        setError('No anomalous events available for explanation.');
      }
    } catch (err) {
      console.error('Failed to load explanation:', err);
      setError('Failed to load explanation for ' + (targetUser || paramUserId || 'user'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [paramUserId, paramDate]);

  useEffect(() => {
    if (paramUserId) {
      setSelectedUser(paramUserId);
      if (paramDate) setSelectedDate(paramDate);
      loadExplanation(paramUserId, paramDate);
    } else {
      loadExplanation();
    }
  }, [paramUserId, paramDate, loadExplanation]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadExplanation(selectedUser, selectedDate);
  };

  const handleSelectAnomaly = (u, d) => {
    const cleanDate = d.includes('T') ? d.split('T')[0] : d;
    setSelectedUser(u);
    setSelectedDate(cleanDate);
    loadExplanation(u, cleanDate);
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
                <p className="text-secondary mt-3 mb-0">Loading behavioral explanation...</p>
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

  if (!explanation) {
    return (
      <div className="page-container">
        <Navbar />
        <Container fluid className="py-4">
          <Alert variant="warning">No explanation found for this user/date.</Alert>
        </Container>
      </div>
    );
  }

  const riskLevelVariants = {
    LOW: 'success',
    MEDIUM: 'warning',
    HIGH: 'danger',
    CRITICAL: 'danger',
  };

  return (
    <div className="page-container">
      <Navbar />

      <Container fluid className="py-4">
        {/* Header */}
        <Row className="mb-4 align-items-center g-3">
          <Col md={7} lg={8}>
            <div className="d-flex align-items-center gap-2 flex-wrap mb-2">
              <Link to="/anomalies" className="btn btn-outline-secondary btn-sm shadow-xs">
                <FaArrowLeft className="me-1" /> Back to Anomalies
              </Link>
              <Link to={`/users/${explanation.user_id}`} className="btn btn-outline-primary btn-sm shadow-xs">
                <FaUserShield className="me-1" /> User Profile
              </Link>
              <Badge bg="light" text="dark" className="fs-6 px-3 py-1 border shadow-xs">
                {explanation.date ? format(new Date(explanation.date), 'MMMM d, yyyy') : 'Event Date'}
              </Badge>
              {availableAnomalies.length > 0 && (
                <div className="d-flex align-items-center gap-1 ms-0 ms-md-2 mt-1 mt-md-0">
                  <span className="text-secondary small me-1 fw-semibold text-nowrap">Switch Anomaly:</span>
                  <select
                    className="form-select form-select-sm shadow-xs"
                    style={{ width: 'auto', minWidth: '190px' }}
                    value={`${explanation.user_id}_${explanation.date ? explanation.date.split('T')[0] : ''}`}
                    onChange={(e) => {
                      const [u, d] = e.target.value.split('_');
                      handleSelectAnomaly(u, d);
                    }}
                  >
                    {availableAnomalies.map((a, idx) => {
                      const d = a.date ? a.date.split('T')[0] : '';
                      return (
                        <option key={idx} value={`${a.user_id}_${d}`}>
                          {a.user_id} - {d} ({a.risk_level})
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}
            </div>
            <h1 className="h3 mb-1 fw-bold">Behavioral Explanation</h1>
            <p className="text-secondary mb-0">
              Explainable AI analysis for user <span className="font-mono fw-semibold text-primary">{explanation.user_id}</span> on {explanation.date ? format(new Date(explanation.date), 'MMMM d, yyyy') : 'selected date'}
            </p>
          </Col>
          <Col md={5} lg={4}>
            <div className="d-flex gap-2 justify-content-md-end align-items-center flex-wrap">
              <Button variant="outline-secondary" size="sm" onClick={handleRefresh} disabled={refreshing} className="shadow-xs d-flex align-items-center">
                <FaSyncAlt className={`me-1 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
              <Button variant="outline-primary" size="sm" onClick={() => window.print()} className="shadow-xs d-flex align-items-center">
                <FaDownload className="me-1" /> Export Report
              </Button>
            </div>
          </Col>
        </Row>

        {/* Risk Summary Cards */}
        <Row className="mb-4 g-3">
          <Col xs={12} sm={6} md={3}>
            <StatCard
              title="Risk Score"
              value={`${explanation.risk_score?.toFixed(1) || 0}/100`}
              variant={riskLevelVariants[explanation.risk_level] || 'default'}
              icon={FaShieldAlt}
            />
          </Col>
          <Col xs={12} sm={6} md={3}>
            <StatCard
              title="Risk Level"
              value={explanation.risk_level}
              variant={riskLevelVariants[explanation.risk_level] || 'default'}
              icon={FaExclamationTriangle}
            />
          </Col>
          <Col xs={12} sm={6} md={3}>
            <StatCard
              title="Top Features"
              value={explanation.feature_explanations?.length || 0}
              variant="primary"
              icon={FaChartLine}
            />
          </Col>
          <Col xs={12} sm={6} md={3}>
            <StatCard
              title="Generated"
              value={explanation.timestamp ? format(new Date(explanation.timestamp), 'HH:mm:ss') : 'Active'}
              variant="default"
              icon={FaClock}
            />
          </Col>
        </Row>

        {/* Summary Explanation */}
        <Row className="mb-4">
          <Col md={12}>
            <Card className="border">
              <Card.Header className="bg-card border-bottom py-3 px-4 d-flex align-items-center">
                <FaShieldAlt className="text-primary me-2 fs-5" />
                <h5 className="mb-0 fw-semibold text-primary">Behavioral Analysis Summary</h5>
              </Card.Header>
              <Card.Body className="p-4" style={{ backgroundColor: 'var(--accent-blue-muted)', borderRadius: '0 0 var(--radius-md) var(--radius-md)' }}>
                <p className="lead mb-0 text-dark" style={{ fontSize: '1.05rem', lineHeight: '1.65' }}>
                  {explanation.summary_explanation}
                </p>
              </Card.Body>
            </Card>
          </Col>
        </Row>

        <Row className="mb-4 g-3">
          {/* User Profile & Risk Assessment */}
          <Col md={6} className="mb-3 mb-md-0">
            <Card className="h-100 border">
              <Card.Header className="bg-card border-bottom py-3 px-4 d-flex align-items-center">
                <FaUserShield className="text-info me-2 fs-5" />
                <h5 className="mb-0 fw-semibold">User Profile Information</h5>
              </Card.Header>
              <Card.Body className="p-4">
                <Row>
                  <Col md={6}>
                    <p className="mb-2"><strong>User ID:</strong> <span className="font-mono text-primary fw-medium">{explanation.user_id}</span></p>
                    <p className="mb-2"><strong>Date:</strong> {explanation.date ? format(new Date(explanation.date), 'MMMM d, yyyy') : 'N/A'}</p>
                  </Col>
                  <Col md={6}>
                    <p className="mb-2"><strong>Risk Score:</strong> <span className="font-mono fw-bold text-danger" style={{ fontSize: '1.125rem' }}>{explanation.risk_score?.toFixed(1) || 0} / 100</span></p>
                    <p className="mb-0"><strong>Risk Level:</strong>
                      <Badge bg={riskLevelVariants[explanation.risk_level] || 'secondary'} className="fs-6 ms-2">
                        {explanation.risk_level}
                      </Badge>
                    </p>
                  </Col>
                </Row>
              </Card.Body>
            </Card>
          </Col>
          <Col md={6}>
            <Card className="h-100 border">
              <Card.Header className="bg-card border-bottom py-3 px-4 d-flex align-items-center">
                <FaShieldAlt className="text-primary me-2 fs-5" />
                <h5 className="mb-0 fw-semibold">Risk Assessment Details</h5>
              </Card.Header>
              <Card.Body className="p-4">
                <Table className="table table-sm table-borderless mb-0">
                  <tbody>
                    <tr>
                      <td className="text-secondary" style={{ width: '50%' }}>Current Risk Score</td>
                      <td className="fw-bold font-mono">{explanation.current_risk_score?.toFixed(1) || explanation.risk_score?.toFixed(1) || 0}</td>
                    </tr>
                    <tr>
                      <td className="text-secondary">Average Risk Score</td>
                      <td className="font-mono">{explanation.avg_risk_score?.toFixed(2) || 0}</td>
                    </tr>
                    <tr>
                      <td className="text-secondary">Maximum Risk Score</td>
                      <td className="font-mono">{explanation.max_risk_score?.toFixed(2) || 0}</td>
                    </tr>
                    <tr>
                      <td className="text-secondary">Risk Level Classification</td>
                      <td>
                        <Badge bg={riskLevelVariants[explanation.risk_level] || 'secondary'} className="fs-6">
                          {explanation.risk_level}
                        </Badge>
                      </td>
                    </tr>
                  </tbody>
                </Table>
              </Card.Body>
            </Card>
          </Col>
        </Row>

        {/* Feature Contribution Analysis */}
        {explanation.feature_explanations && explanation.feature_explanations.length > 0 ? (
          <>
            <Row className="mb-4">
              <Col md={12}>
                <Card className="border">
                  <Card.Header className="bg-card border-bottom py-3 px-4 d-flex justify-content-between align-items-center">
                    <div className="d-flex align-items-center">
                      <FaChartLine className="text-warning me-2 fs-5" />
                      <h5 className="mb-0 fw-semibold">Feature Contribution Analysis</h5>
                    </div>
                    <span className="text-secondary small">Temporal UEBA Deviations vs Baseline</span>
                  </Card.Header>
                  <Card.Body className="p-0">
                    <Table className="table table-sm table-hover mb-0 align-middle">
                      <thead className="table-light border-bottom">
                        <tr>
                          <th style={{ width: '40px', padding: '12px 16px' }}>#</th>
                          <th style={{ width: '160px' }}>Feature</th>
                          <th>Description</th>
                          <th className="text-center" style={{ width: '100px' }}>Current</th>
                          <th className="text-center" style={{ width: '100px' }}>Baseline</th>
                          <th className="text-center" style={{ width: '100px' }}>Dev%</th>
                          <th className="text-center" style={{ width: '100px' }}>Z-Score</th>
                          <th className="text-center" style={{ width: '110px', paddingRight: '16px' }}>Risk Contrib</th>
                        </tr>
                      </thead>
                      <tbody>
                        {explanation.feature_explanations.map((f, index) => (
                          <tr key={index}>
                            <td className="fw-medium text-center" style={{ padding: '10px 16px' }}>{index + 1}</td>
                            <td className="font-mono fw-medium text-primary">{f.feature_name}</td>
                            <td className="text-secondary small">{f.feature_description}</td>
                            <td className="text-center font-mono fw-medium">{f.current_value?.toFixed(2) || 0}</td>
                            <td className="text-center font-mono text-secondary">{f.baseline_value?.toFixed(2) || 0}</td>
                            <td className="text-center font-mono" style={{
                              color: f.relative_deviation > 0 ? '#d97706' : f.relative_deviation < 0 ? '#16a34a' : 'var(--text-secondary)',
                              fontWeight: 600
                            }}>
                              {f.relative_deviation >= 0 ? '+' : ''}{f.relative_deviation?.toFixed(1) || 0}%
                            </td>
                            <td className="text-center font-mono" style={{
                              color: f.z_score > 2 ? '#dc2626' : f.z_score > 0.5 ? '#d97706' : f.z_score < -2 ? '#16a34a' : f.z_score < -0.5 ? '#2563eb' : 'var(--text-secondary)',
                              fontWeight: 600
                            }}>
                              {f.z_score?.toFixed(2) || 0}
                            </td>
                            <td className="text-center" style={{ paddingRight: '16px' }}>
                              <Badge bg="info" className="fs-6 px-2 py-1 text-white">
                                {f.contribution_to_risk?.toFixed(1) || 0}
                              </Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  </Card.Body>
                </Card>
              </Col>
            </Row>

            {/* Detailed Explanation */}
            <Row className="mb-4">
              <Col md={12}>
                <Card className="border">
                  <Card.Header className="bg-card border-bottom py-3 px-4 d-flex align-items-center">
                    <FaFileAlt className="text-primary me-2 fs-5" />
                    <h5 className="mb-0 fw-semibold">Detailed Analysis Report</h5>
                  </Card.Header>
                  <Card.Body className="p-4">
                    <pre style={{
                      background: '#f8fafc',
                      border: '1px solid var(--border-primary)',
                      borderRadius: '8px',
                      padding: '20px',
                      fontSize: '0.875rem',
                      lineHeight: 1.7,
                      maxHeight: '400px',
                      overflow: 'auto',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      color: 'var(--text-primary)',
                      fontFamily: 'var(--font-mono)'
                    }}>
                      {explanation.detailed_explanation}
                    </pre>
                  </Card.Body>
                </Card>
              </Col>
            </Row>

            {/* Investigation Recommendations */}
            <Row className="mb-4">
              <Col md={12}>
                <Card className="border">
                  <Card.Header className="bg-card border-bottom py-3 px-4 d-flex align-items-center">
                    <FaCheckCircle className="text-success me-2 fs-5" />
                    <h5 className="mb-0 fw-semibold">Investigation Recommendations</h5>
                  </Card.Header>
                  <Card.Body className="p-4">
                    <ListGroup variant="flush">
                      <ListGroupItem className="px-0 py-3">
                        <div className="d-flex align-items-start">
                          <span className="badge bg-danger-subtle text-danger border border-danger-subtle px-2 py-1 fw-bold me-3 text-nowrap">Immediate Actions</span>
                          <ul className="mb-0 flex-grow-1 ps-3 text-secondary">
                            <li>Review authentication logs for the specified date</li>
                            <li>Correlate with other security events from this time period</li>
                            <li>Verify if anomalous behavior corresponds to legitimate business activities</li>
                          </ul>
                        </div>
                      </ListGroupItem>
                      <ListGroupItem className="px-0 py-3">
                        <div className="d-flex align-items-start">
                          <span className="badge bg-primary-subtle text-primary border border-primary-subtle px-2 py-1 fw-bold me-3 text-nowrap">Follow-up Steps</span>
                          <ul className="mb-0 flex-grow-1 ps-3 text-secondary">
                            <li>Consider temporal factors (weekend, holiday, shift changes)</li>
                            <li>Document findings and escalate if necessary per SOC procedures</li>
                            <li>Monitor user behavior for continued anomalies</li>
                            <li>Consider additional authentication challenges if risk persists</li>
                          </ul>
                        </div>
                      </ListGroupItem>
                      <ListGroupItem className="px-0 py-3">
                        <div className="d-flex align-items-start">
                          <span className="badge bg-info-subtle text-info border border-info-subtle px-2 py-1 fw-bold me-3 text-nowrap">Contextual Factors</span>
                          <ul className="mb-0 flex-grow-1 ps-3 text-secondary">
                            <li>Check for any scheduled maintenance or system changes</li>
                            <li>Review recent access patterns for similar users</li>
                            <li>Consider upcoming events that might explain behavior changes</li>
                          </ul>
                        </div>
                      </ListGroupItem>
                    </ListGroup>
                  </Card.Body>
                </Card>
              </Col>
            </Row>
          </>
        ) : (
          <Row className="mb-4">
            <Col md={12}>
              <Card className="border">
                <Card.Header className="bg-card border-bottom py-3 px-4 d-flex align-items-center">
                  <FaFileAlt className="text-info me-2 fs-5" />
                  <h5 className="mb-0 fw-semibold">Additional Information</h5>
                </Card.Header>
                <Card.Body className="p-4">
                  <p className="text-secondary mb-0">
                    No detailed feature contributions are available for this explanation.
                    This may occur when the anomaly detection model doesn't provide
                    feature-level insights or when the explanation data is incomplete.
                  </p>
                </Card.Body>
              </Card>
            </Col>
          </Row>
        )}
      </Container>
    </div>
  );
};

export default ExplanationPage;