import React, { useEffect, useState, useCallback } from 'react';
import { Container, Row, Col, Card, Spinner, Alert, Badge, Button, Dropdown, ButtonGroup } from 'react-bootstrap';
import { Link, useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { FaSyncAlt, FaChartLine, FaExclamationTriangle, FaUsers, FaFilter, FaEye, FaShieldAlt } from 'react-icons/fa';
import apiService from '../services/api';
import { toTrendRows, toRiskCounts, toHeatmapRows } from '../services/dashboardAdapters';
import { Navbar } from '../components/layout';
import { StatCard } from '../components/ui';
import { AnomalyTrendChart, RiskDistributionChart, UserActivityHeatmap } from '../components/charts';

const Dashboard = () => {
  const navigate = useNavigate();
  const [summary, setSummary] = useState(null);
  const [anomalyTrend, setAnomalyTrend] = useState([]);
  const [riskDistribution, setRiskDistribution] = useState({});
  const [heatmapData, setHeatmapData] = useState([]);
  const [recentAnomalies, setRecentAnomalies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [timeRange, setTimeRange] = useState('30d');
  const [heatmapMetric, setHeatmapMetric] = useState('auth_count');
  const [refreshing, setRefreshing] = useState(false);

  const fetchDashboardData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      // Fetch all dashboard data in parallel
      const [
        summaryResp,
        trendResp,
        riskResp,
        heatmapResp,
        anomaliesResp,
      ] = await Promise.allSettled([
        apiService.getDashboardSummary(),
        apiService.getAnomalyTrendChart({ days: timeRange === '7d' ? 7 : timeRange === '30d' ? 30 : 90 }),
        apiService.getRiskDistributionChart(),
        apiService.getUserActivityHeatmap({ days: timeRange === '7d' ? 7 : timeRange === '30d' ? 30 : 90 }),
        apiService.getAnomalies({ limit: 10, days: timeRange === '7d' ? 7 : timeRange === '30d' ? 30 : 90 }),
      ]);

      if (summaryResp.status === 'fulfilled') setSummary(summaryResp.value.data);
      // The API returns Chart.js-style envelopes; normalise to what the components expect.
      if (trendResp.status === 'fulfilled') setAnomalyTrend(toTrendRows(trendResp.value.data));
      if (riskResp.status === 'fulfilled') setRiskDistribution(toRiskCounts(riskResp.value.data));
      if (heatmapResp.status === 'fulfilled') setHeatmapData(toHeatmapRows(heatmapResp.value.data));
      if (anomaliesResp.status === 'fulfilled') setRecentAnomalies(anomaliesResp.value.data || []);

    } catch (err) {
      console.error('Dashboard error:', err);
      setError('Failed to load dashboard data');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [timeRange]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const handleRefresh = () => {
    setRefreshing(true);
    fetchDashboardData();
  };

  const handleTimeRangeChange = (range) => {
    setTimeRange(range);
  };

  const handleHeatmapMetricChange = (metric) => {
    setHeatmapMetric(metric);
  };

  if (loading && !summary) {
    return (
      <div className="dashboard-page">
        <Navbar />
        <Container className="my-4">
          <Row className="justify-content-center">
            <Col md={8} lg={6}>
              <Card className="text-center py-5">
                <Card.Body>
                  <Spinner animation="border" role="status" size="lg" variant="primary" style={{ width: '3rem', height: '3rem' }}>
                    <span className="visually-hidden">Loading dashboard...</span>
                  </Spinner>
                  <div className="mt-3">
                    <h5>Loading BehavioralShield Dashboard</h5>
                    <p className="text-secondary">Fetching latest security analytics</p>
                  </div>
                </Card.Body>
              </Card>
            </Col>
          </Row>
        </Container>
      </div>
    );
  }

  if (error) {
    return (
      <div className="dashboard-page">
        <Navbar />
        <Container className="my-4">
          <Alert variant="danger" className="d-flex align-items-center">
            <FaExclamationTriangle className="me-2" />
            {error}
          </Alert>
          <Button variant="outline-primary" onClick={handleRefresh}>
            <FaSyncAlt className="me-1" /> Retry
          </Button>
        </Container>
      </div>
    );
  }

  const latestDatasetDate = summary?.recent_trend?.[0]?.date
    ? format(new Date(summary.recent_trend[0].date), 'MMM d, yyyy')
    : 'Latest Date';

  // Calculate stats for stat cards
  const stats = [
    {
      title: 'Users Monitored',
      value: summary?.total_users_monitored || 0,
      icon: FaUsers,
      variant: 'primary',
      trend: summary?.users_trend,
      trendLabel: 'human users',
    },
    {
      title: 'High Risk Users',
      value: summary?.high_risk_users || 0,
      icon: FaExclamationTriangle,
      variant: 'risk-high',
      trend: summary?.high_risk_trend,
      trendLabel: 'avg risk >= 60',
    },
    {
      title: 'Anomalies on Latest Dataset Date',
      value: summary?.anomalies_detected_today || 0,
      icon: FaChartLine,
      variant: 'risk-critical',
      trend: summary?.anomalies_trend,
      trendLabel: latestDatasetDate,
    },
    {
      title: 'User Days Analyzed',
      value: (summary?.total_user_days_analyzed || 0).toLocaleString(),
      icon: FaChartLine,
      variant: 'default',
      trend: summary?.days_trend,
      trendLabel: '463 total historical anomalies',
    },
  ];

  return (
    <div className="dashboard-page">
      <Navbar />

      <Container fluid className="py-4">
        {/* Header */}
        <Row className="mb-4 align-items-center g-3">
          <Col md={7} lg={8}>
            <div className="d-flex align-items-center gap-2 mb-2 flex-wrap">
              <span className="badge bg-primary-subtle text-primary border border-primary-subtle px-2 py-1 fw-bold font-mono" style={{ fontSize: '0.72rem', letterSpacing: '0.06em' }}>
                <FaShieldAlt className="me-1" /> ENTERPRISE UEBA
              </span>
              <span className="badge bg-success-subtle text-success border border-success-subtle px-2 py-1 fw-semibold d-inline-flex align-items-center" style={{ fontSize: '0.72rem' }}>
                <span className="status-dot-pulse me-1"></span> LIVE MONITORING
              </span>
              <span className="badge bg-secondary-subtle text-secondary border border-secondary-subtle px-2 py-1 fw-normal" style={{ fontSize: '0.72rem' }}>
                LANL Active Directory
              </span>
            </div>
            <h1 className="h2 mb-1 fw-bold text-dark" style={{ letterSpacing: '-0.025em', fontSize: '1.95rem' }}>
              Behavioral<span style={{ color: 'var(--accent-blue)' }}>Shield</span>
              <span className="text-secondary fw-normal fs-5 ms-2 d-none d-sm-inline">| Security Operations Center</span>
            </h1>
            <p className="text-secondary mb-0" style={{ fontSize: '0.925rem' }}>
              Autonomous insider threat intelligence, temporal baseline profiling & explainable anomaly scoring
            </p>
          </Col>
          <Col md={5} lg={4}>
            <div className="d-flex align-items-center justify-content-md-end gap-2 flex-wrap">
              <Dropdown as={ButtonGroup} size="sm">
                <Dropdown.Toggle variant="outline-secondary" size="sm" id="dropdown-time-range" className="d-flex align-items-center shadow-xs">
                  <FaFilter className="me-1 text-primary" />
                  Time Range: {timeRange === '7d' ? '7 Days' : timeRange === '30d' ? '30 Days' : '90 Days'}
                </Dropdown.Toggle>
                <Dropdown.Menu align="end">
                  <Dropdown.Item onClick={() => handleTimeRangeChange('7d')}>Last 7 Days</Dropdown.Item>
                  <Dropdown.Item onClick={() => handleTimeRangeChange('30d')}>Last 30 Days</Dropdown.Item>
                  <Dropdown.Item onClick={() => handleTimeRangeChange('90d')}>Last 90 Days</Dropdown.Item>
                </Dropdown.Menu>
              </Dropdown>
              <Button variant="outline-primary" size="sm" onClick={handleRefresh} disabled={refreshing} className="shadow-xs d-flex align-items-center">
                <FaSyncAlt className={`me-1 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            </div>
          </Col>
        </Row>

        {/* Stat Cards */}
        <Row className="mb-4 g-3">
          {stats.map((stat, index) => (
            <Col key={index} xs={12} sm={6} lg={3}>
              <StatCard
                title={stat.title}
                value={stat.value}
                icon={stat.icon}
                variant={stat.variant}
                trend={stat.trend}
                trendLabel={stat.trendLabel}
                onClick={() => { /* navigate to relevant page */ }}
              />
            </Col>
          ))}
        </Row>

        {/* Charts Row 1 */}
        <Row className="mb-4 g-3">
          <Col xl={8} lg={7} className="mb-3 mb-xl-0">
            <Card className="h-100">
              <Card.Header className="d-flex justify-content-between align-items-center">
                <h5 className="mb-0">Anomaly Trend</h5>
                <div className="d-flex align-items-center gap-2">
                  <Badge
                    variant={anomalyTrend && anomalyTrend.length > 0 && anomalyTrend.some(d => d.critical_count > 0) ? 'danger' : 'success'}
                    className="fs-6 align-self-center"
                    style={{ minWidth: '80px', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  >
                    {anomalyTrend && anomalyTrend.length > 0 && anomalyTrend.some(d => d.critical_count > 0) && anomalyTrend.length > 0 ? 'Critical' : anomalyTrend && anomalyTrend.length > 0 && anomalyTrend.some(d => d.high_count > 0) ? 'High' : 'Normal'}
                  </Badge>
                </div>
              </Card.Header>
              <Card.Body className="p-0" style={{ height: '350px' }}>
                <AnomalyTrendChart
                  data={anomalyTrend}
                  height="350px"
                  showRiskBreakdown={Boolean(anomalyTrend && anomalyTrend.length > 0 && anomalyTrend.some(d => d.low_count !== undefined))}
                  timeRange={timeRange}
                  aria-label="Anomaly trend over time showing daily anomaly counts by risk level"
                />
              </Card.Body>
            </Card>
          </Col>

          <Col xl={4} lg={5}>
            <Card className="h-100">
              <Card.Header>
                <h5 className="mb-0">Risk Distribution</h5>
              </Card.Header>
              <Card.Body className="p-0" style={{ height: '350px' }}>
                <RiskDistributionChart
                  data={riskDistribution}
                  height="350px"
                  variant="doughnut"
                  showLegend={true}
                  showPercentages={true}
                  aria-label="Risk level distribution showing count and percentage of users at each risk level"
                />
              </Card.Body>
            </Card>
          </Col>
        </Row>

        {/* Charts Row 2: Full Width User Activity Heatmap */}
        <Row className="mb-4 g-3">
          <Col md={12}>
            <Card className="h-100">
              <Card.Header className="d-flex justify-content-between align-items-center flex-wrap gap-2 py-3 px-4">
                <div className="d-flex align-items-center gap-2">
                  <h5 className="mb-0 fw-bold">User Activity Heatmap</h5>
                  <span className="badge bg-light text-secondary border d-none d-sm-inline" style={{ fontSize: '0.7rem' }}>
                    Continuous Calendar Matrix
                  </span>
                </div>
                <Dropdown as={ButtonGroup} size="sm">
                  <Dropdown.Toggle variant="outline-secondary" size="sm" id="dropdown-heatmap-metric" className="d-flex align-items-center shadow-xs">
                    <FaChartLine className="me-1 text-primary" />
                    Metric: {heatmapMetric === 'auth_count' ? 'Auth Volume' : heatmapMetric === 'risk_score' ? 'Risk Score' : 'Anomalies'}
                  </Dropdown.Toggle>
                  <Dropdown.Menu align="end">
                    <Dropdown.Item onClick={() => handleHeatmapMetricChange('auth_count')}>Auth Volume</Dropdown.Item>
                    <Dropdown.Item onClick={() => handleHeatmapMetricChange('risk_score')}>Risk Score</Dropdown.Item>
                    <Dropdown.Item onClick={() => handleHeatmapMetricChange('anomaly')}>Anomalies</Dropdown.Item>
                  </Dropdown.Menu>
                </Dropdown>
              </Card.Header>
              <Card.Body className="p-0" style={{ minHeight: '480px' }}>
                <UserActivityHeatmap
                  data={heatmapData}
                  height="480px"
                  metric={heatmapMetric}
                  colorScheme={heatmapMetric === 'risk_score' ? 'red' : heatmapMetric === 'anomaly' ? 'purple' : 'blue'}
                  showTooltip={true}
                  aria-label="Calendar heatmap showing daily user activity intensity"
                  onCellClick={() => navigate('/anomalies')}
                />
              </Card.Body>
            </Card>
          </Col>
        </Row>

        {/* Row 3: Top Anomalous Users & Recent Anomalies */}
        <Row className="mb-4 g-3">
          <Col xl={7} lg={6}>
            <Card className="h-100">
              <Card.Header className="d-flex justify-content-between align-items-center">
                <h5 className="mb-0"><FaUsers className="me-2 text-primary" /> Top Flagged Anomalous Users</h5>
                <Link to="/users?risk_level=HIGH" className="btn btn-sm btn-link text-primary p-0 text-decoration-none fw-semibold">
                  All Users →
                </Link>
              </Card.Header>
              <Card.Body className="p-0">
                <div className="table-responsive">
                  <table className="table table-hover align-middle mb-0">
                    <thead className="table-light">
                      <tr>
                        <th className="ps-3">User ID</th>
                        <th className="text-center">Avg Risk</th>
                        <th className="text-center">Risk Level</th>
                        <th className="text-center">Anomaly Count</th>
                        <th className="text-center">Last Active</th>
                        <th className="text-end pe-3">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(summary?.top_anomalous_users || []).slice(0, 5).map((u, i) => (
                        <tr key={u.user_id || i}>
                          <td className="ps-3 font-mono fw-semibold">
                            <Link to={`/users/${u.user_id}`} className="text-primary text-decoration-none">
                              {u.user_id}
                            </Link>
                          </td>
                          <td className="text-center font-mono fw-bold" style={{
                            color: u.risk_score >= 80 ? '#dc2626' : u.risk_score >= 60 ? '#ea580c' : '#d97706'
                          }}>
                            {Number(u.risk_score).toFixed(2)}
                          </td>
                          <td className="text-center">
                            <span className={`badge bg-${u.risk_level === 'CRITICAL' ? 'danger' : u.risk_level === 'HIGH' ? 'warning' : 'secondary'}`}>
                              {u.risk_level}
                            </span>
                          </td>
                          <td className="text-center font-mono">
                            <span className="badge bg-light text-dark border">
                              {u.anomaly_count || 0} days
                            </span>
                          </td>
                          <td className="text-center text-secondary small">
                            {u.last_seen ? format(new Date(u.last_seen), 'MMM d, yyyy') : 'N/A'}
                          </td>
                          <td className="text-end pe-3">
                            <Link to={`/users/${u.user_id}`} className="btn btn-sm btn-outline-secondary py-1 px-2">
                              <FaEye className="me-1" /> Profile
                            </Link>
                          </td>
                        </tr>
                      ))}
                      {(!summary?.top_anomalous_users || summary.top_anomalous_users.length === 0) && (
                        <tr>
                          <td colSpan="6" className="text-center text-secondary py-4">
                            No high-risk users detected
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </Card.Body>
            </Card>
          </Col>

          <Col xl={5} lg={6}>
            <Card className="h-100">
              <Card.Header className="d-flex justify-content-between align-items-center">
                <h5 className="mb-0">Recent Anomalies</h5>
                <Link to="/anomalies" className="btn btn-sm btn-link text-primary p-0 text-decoration-none fw-semibold">
                  View All →
                </Link>
              </Card.Header>
              <Card.Body className="p-0">
                <div className="anomaly-list" style={{ maxHeight: '350px', overflowY: 'auto' }}>
                  {(recentAnomalies.length > 0 ? recentAnomalies.slice(0, 8) : anomalyTrend.slice(-7).flatMap(day => day.critical_anomalies || [])).map((anomaly, idx) => {
                    const anomDate = anomaly.date ? new Date(anomaly.date) : new Date();
                    const formattedDate = format(anomDate, 'MMM d, yyyy');
                    const dateStr = format(anomDate, 'yyyy-MM-dd');
                    const badgeVariant = anomaly.risk_level === 'CRITICAL' ? 'danger' : anomaly.risk_level === 'HIGH' ? 'warning' : 'info';
                    return (
                      <div
                        key={`${anomaly.user_id}-${anomaly.date || idx}`}
                        className="anomaly-item d-flex align-items-center p-3 border-bottom"
                        style={{ borderColor: 'var(--border-primary)' }}
                      >
                        <div className="flex-grow-1 min-w-0 me-2">
                          <div className="d-flex align-items-center gap-2 mb-1 flex-wrap">
                            <span className={`badge bg-${badgeVariant}`}>{anomaly.risk_level || 'HIGH'}</span>
                            <Link to={`/users/${anomaly.user_id}`} className="fw-semibold text-primary font-mono text-decoration-none">
                              {anomaly.user_id}
                            </Link>
                            <span className="text-secondary small">{formattedDate}</span>
                          </div>
                          <div className="text-secondary small text-truncate-1">
                            Risk: <strong>{anomaly.risk_score ? Number(anomaly.risk_score).toFixed(1) : 0}/100</strong> • {anomaly.explanation || 'Behavioral deviation detected'}
                          </div>
                        </div>
                        <Link
                          to={`/explanations/${anomaly.user_id}/${dateStr}`}
                          className="btn btn-sm btn-outline-primary flex-shrink-0"
                        >
                          <FaEye className="me-1" /> Explain
                        </Link>
                      </div>
                    );
                  })}
                  {recentAnomalies.length === 0 && anomalyTrend.length === 0 && (
                    <div className="text-center p-4 text-secondary">
                      <FaExclamationTriangle className="mb-2" style={{ fontSize: '2rem', opacity: 0.5 }} />
                      <p className="mb-0">No anomalies detected in this period</p>
                    </div>
                  )}
                </div>
              </Card.Body>
            </Card>
          </Col>
        </Row>

        {/* Row 4: UEBA Detection Telemetry */}
        <Row className="mb-4">
          <Col md={12}>
            <Card>
              <Card.Header>
                <h5 className="mb-0"><FaExclamationTriangle className="me-2 text-warning" /> UEBA Detection Telemetry</h5>
              </Card.Header>
              <Card.Body>
                <div className="p-3 mb-3 rounded border" style={{ background: 'var(--bg-tertiary)' }}>
                  <Row className="g-3">
                    <Col sm={6} md={3}>
                      <span className="text-secondary small d-block">Dataset Source:</span>
                      <span className="fw-semibold small font-mono">LANL Comprehensive Auth</span>
                    </Col>
                    <Col sm={6} md={3}>
                      <span className="text-secondary small d-block">Detection Model:</span>
                      <span className="fw-semibold small">Isolation Forest (UEBA)</span>
                    </Col>
                    <Col sm={6} md={3}>
                      <span className="text-secondary small d-block">Feature Space:</span>
                      <span className="fw-semibold small">10 User-Day Temporal Vectors</span>
                    </Col>
                    <Col sm={6} md={3}>
                      <span className="text-secondary small d-block">Explainability:</span>
                      <span className="fw-semibold small">Z-Score Behavioral Attribution</span>
                    </Col>
                  </Row>
                </div>

                <div className="alert alert-info py-2 px-3 mb-0" style={{ fontSize: '0.8125rem' }}>
                  <strong>Operational Notice:</strong> Detected anomalies indicate statistically significant behavioral deviations from personal baselines, providing explainable indicators for SOC triage.
                </div>
              </Card.Body>
            </Card>
          </Col>
        </Row>

        {/* Quick Actions */}
        <Row className="g-3">
          <Col md={4}>
            <Card className="h-100 border-primary">
              <Card.Body className="d-flex flex-column align-items-center text-center p-4">
                <FaUsers className="mb-3" style={{ fontSize: '2.5rem', color: 'var(--accent-blue)' }} />
                <h5 className="mb-2">User Monitoring</h5>
                <p className="text-secondary small mb-3">View all monitored users, search, filter, and analyze risk profiles</p>
                <Link to="/users" className="btn btn-primary mt-auto">
                  <FaEye className="me-1" /> View Users
                </Link>
              </Card.Body>
            </Card>
          </Col>
          <Col md={4}>
            <Card className="h-100 border-warning">
              <Card.Body className="d-flex flex-column align-items-center text-center p-4">
                <FaExclamationTriangle className="mb-3" style={{ fontSize: '2.5rem', color: 'var(--accent-yellow)' }} />
                <h5 className="mb-2">Anomaly Investigation</h5>
                <p className="text-secondary small mb-3">Review detected anomalies with detailed explanations and evidence</p>
                <Link to="/anomalies" className="btn btn-warning mt-auto" style={{ color: 'var(--text-inverse)' }}>
                  <FaEye className="me-1" /> View Anomalies
                </Link>
              </Card.Body>
            </Card>
          </Col>
          <Col md={4}>
            <Card className="h-100 border-info">
              <Card.Body className="d-flex flex-column align-items-center text-center p-4">
                <FaChartLine className="mb-3" style={{ fontSize: '2.5rem', color: 'var(--accent-cyan)' }} />
                <h5 className="mb-2">Model Performance</h5>
                <p className="text-secondary small mb-3">Monitor Isolation Forest model metrics and retrain when needed</p>
                <Link to="/models" className="btn btn-info mt-auto" style={{ color: 'var(--text-inverse)' }}>
                  <FaEye className="me-1" /> View Models
                </Link>
              </Card.Body>
            </Card>
          </Col>
        </Row>
      </Container>
    </div>
  );
};

export default Dashboard;