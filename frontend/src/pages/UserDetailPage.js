import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Container, Row, Col, Card, Spinner, Alert, Badge, Button, Table, ProgressBar, Nav } from 'react-bootstrap';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { FaSyncAlt, FaChartLine, FaExclamationTriangle, FaArrowLeft, FaUserShield, FaClock, FaShieldAlt } from 'react-icons/fa';
import apiService from '../services/api';
import { Navbar } from '../components/layout';
import { StatCard } from '../components/ui';
import { UserActivityChart, UserActivityHeatmap, RiskDistributionChart } from '../components/charts';

const UserDetailPage = () => {
  const { userId } = useParams();
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [timeline, setTimeline] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('profile');
  const [heatmapMetric, setHeatmapMetric] = useState('auth_count');
  const [refreshing, setRefreshing] = useState(false);

  const loadUserData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [userResp, timelineResp] = await Promise.all([
        apiService.getUser(userId),
        apiService.getUserTimeline(userId, 90),
      ]);
      const rawUser = userResp.data || {};
      const profile = rawUser.profile || {};
      const assessment = rawUser.risk_assessment || {};
      const normalizedUser = {
        ...rawUser,
        ...profile,
        user_id: rawUser.user_id || userId,
        total_days: profile.total_days_observed ?? profile.total_days ?? rawUser.total_days ?? 0,
        total_auth: profile.total_authentications ?? profile.total_auth ?? rawUser.total_auth ?? 0,
        avg_daily_auth: profile.avg_daily_auth ?? rawUser.avg_daily_auth ?? 0,
        avg_risk_score: profile.avg_risk_score ?? assessment.avg_risk_score ?? rawUser.avg_risk_score ?? 0,
        max_risk_score: profile.max_risk_score ?? assessment.max_risk_score ?? rawUser.max_risk_score ?? 0,
        current_risk_score: assessment.current_risk_score ?? profile.current_risk_score ?? rawUser.current_risk_score ?? 0,
        risk_level: profile.risk_level ?? assessment.risk_level ?? rawUser.risk_level ?? 'LOW',
        total_anomaly_days: profile.total_anomaly_days ?? rawUser.total_anomaly_days ?? 0,
        first_seen: profile.first_seen ?? rawUser.first_seen ?? null,
        last_seen: profile.last_seen ?? rawUser.last_seen ?? null,
      };
      setUser(normalizedUser);
      setTimeline(timelineResp.data?.timeline || []);
    } catch (err) {
      console.error('Failed to load user data:', err);
      setError('Failed to load user data');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [userId]);

  useEffect(() => {
    loadUserData();
  }, [loadUserData]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadUserData();
  };

  // Calculate statistics from timeline
  const stats = useMemo(() =>
    timeline.reduce((acc, day) => {
      acc.totalAuth += day.auth_count || 0;
      acc.anomalyDays += day.anomaly_detected ? 1 : 0;
      acc.highRiskDays += (day.risk_score || 0) >= 60 ? 1 : 0;
      acc.criticalRiskDays += (day.risk_score || 0) >= 80 ? 1 : 0;
      return acc;
    }, { totalAuth: 0, anomalyDays: 0, highRiskDays: 0, criticalRiskDays: 0 }),
  [timeline]);

  const avgDailyAuth = timeline.length > 0 ? stats.totalAuth / timeline.length : 0;
  const anomalyRate = timeline.length > 0 ? (stats.anomalyDays / timeline.length) * 100 : 0;

  // Risk distribution for this user
  const riskDistribution = useMemo(() => {
    const dist = { LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 };
    timeline.forEach(day => {
      const risk = day.risk_score || 0;
      if (risk >= 80) dist.CRITICAL++;
      else if (risk >= 60) dist.HIGH++;
      else if (risk >= 30) dist.MEDIUM++;
      else dist.LOW++;
    });
    return dist;
  }, [timeline]);

  // Determine the best date for explanation: highest risk anomalous day or last observed date
  const explanationDate = useMemo(() => {
    if (timeline && timeline.length > 0) {
      const anomDays = timeline.filter(d => Boolean(d.anomaly_detected || d.is_anomaly || (d.risk_score || 0) >= 60));
      if (anomDays.length > 0) {
        const top = [...anomDays].sort((a, b) => (b.risk_score || 0) - (a.risk_score || 0))[0];
        const d = top.date ? (top.date.includes('T') ? top.date.split('T')[0] : top.date) : '';
        if (d) return d;
      }
      const highest = [...timeline].sort((a, b) => (b.risk_score || 0) - (a.risk_score || 0))[0];
      const d = highest.date ? (highest.date.includes('T') ? highest.date.split('T')[0] : highest.date) : '';
      if (d) return d;
    }
    if (user && user.last_seen) {
      return user.last_seen.includes('T') ? user.last_seen.split('T')[0] : user.last_seen;
    }
    return '';
  }, [timeline, user]);

  const handleCellClick = useCallback((cell) => {
    if (cell && cell.date) {
      const dStr = typeof cell.date === 'string'
        ? (cell.date.includes('T') ? cell.date.split('T')[0] : cell.date)
        : cell.date.toISOString().split('T')[0];
      navigate(`/explanations/${encodeURIComponent(userId)}/${dStr}`);
    }
  }, [navigate, userId]);

  if (loading) {
    return (
      <div className="page-container">
        <Navbar />
        <Container fluid className="py-4">
          <Row className="justify-content-center">
            <Col md={8}>
              <div className="text-center py-5">
                <Spinner animation="border" role="status" size="lg" variant="primary" style={{ width: '3rem', height: '3rem' }} />
                <p className="text-secondary mt-3 mb-0">Loading user profile...</p>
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

  if (!user) {
    return (
      <div className="page-container">
        <Navbar />
        <Container fluid className="py-4">
          <Alert variant="warning">User not found</Alert>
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
            <div className="d-flex align-items-center gap-3">
              <Link to="/users" className="btn btn-outline-secondary btn-sm shadow-xs">
                <FaArrowLeft className="me-1" /> Back
              </Link>
              <div>
                <h1 className="h3 mb-1 fw-bold">User Profile: <span className="font-mono text-primary">{user.user_id}</span></h1>
                <p className="text-secondary mb-0">{user.risk_level} Risk • {user.total_days} days observed</p>
              </div>
            </div>
          </Col>
          <Col md={5} lg={4}>
            <div className="d-flex gap-2 justify-content-md-end align-items-center flex-wrap">
              <Button variant="outline-primary" size="sm" onClick={handleRefresh} disabled={refreshing} className="shadow-xs d-flex align-items-center">
                <FaSyncAlt className={`me-1 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
              <Link
                to={explanationDate ? `/explanations/${userId}/${explanationDate}` : `/explanations/${userId}`}
                className="btn btn-primary btn-sm shadow-xs d-flex align-items-center"
              >
                <FaShieldAlt className="me-1" /> Generate Explanation
              </Link>
            </div>
          </Col>
        </Row>

        {/* Risk Summary Cards */}
        <Row className="mb-4 g-3">
          <Col xs={12} sm={6} md={3}>
            <StatCard
              title="Avg Risk Score"
              value={user.avg_risk_score?.toFixed(2) || 0}
              variant={riskLevelVariants[user.risk_level] || 'default'}
              icon={FaShieldAlt}
              trend={user.risk_trend}
              trendLabel="vs baseline"
            />
          </Col>
          <Col xs={12} sm={6} md={3}>
            <StatCard
              title="Max Risk Score"
              value={user.max_risk_score?.toFixed(2) || 0}
              variant="risk-high"
              icon={FaExclamationTriangle}
              trend={user.max_risk_trend}
              trendLabel="vs baseline"
            />
          </Col>
          <Col xs={12} sm={6} md={3}>
            <StatCard
              title="Anomaly Days"
              value={user.total_anomaly_days || 0}
              variant={user.total_anomaly_days > 0 ? 'risk-critical' : 'default'}
              icon={FaChartLine}
              trend={anomalyRate > 10 ? anomalyRate.toFixed(1) : undefined}
              trendLabel="anomaly rate"
            />
          </Col>
          <Col xs={12} sm={6} md={3}>
            <StatCard
              title="Avg Daily Auth"
              value={avgDailyAuth.toFixed(2)}
              variant="primary"
              icon={FaUserShield}
              trend={user.auth_trend}
              trendLabel="vs baseline"
            />
          </Col>
        </Row>

        {/* Tabs */}
        <Card className="mb-4">
          <Card.Header className="bg-tertiary border-primary p-0">
            <Nav variant="tabs" activeKey={activeTab} onSelect={(key) => setActiveTab(key)} className="border-bottom-0 px-3 pt-2">
              <Nav.Item>
                <Nav.Link eventKey="profile" className="fw-semibold">Profile Overview</Nav.Link>
              </Nav.Item>
              <Nav.Item>
                <Nav.Link eventKey="timeline" className="fw-semibold">Activity Timeline</Nav.Link>
              </Nav.Item>
              <Nav.Item>
                <Nav.Link eventKey="analytics" className="fw-semibold">Risk Analytics</Nav.Link>
              </Nav.Item>
              <Nav.Item>
                <Nav.Link eventKey="heatmap" className="fw-semibold">Activity Heatmap</Nav.Link>
              </Nav.Item>
            </Nav>
          </Card.Header>
          <Card.Body className="p-0">
            {activeTab === 'profile' && (
              <UserProfileTab user={user} riskDistribution={riskDistribution} timelineLength={timeline.length} />
            )}
            {activeTab === 'timeline' && (
              <UserTimelineTab timeline={timeline} stats={stats} userId={userId} />
            )}
            {activeTab === 'analytics' && (
              <UserAnalyticsTab
                timeline={timeline}
                stats={stats}
                riskDistribution={riskDistribution}
                heatmapMetric={heatmapMetric}
                setHeatmapMetric={setHeatmapMetric}
                userId={userId}
                onCellClick={handleCellClick}
              />
            )}
            {activeTab === 'heatmap' && (
              <UserHeatmapTab
                timeline={timeline}
                heatmapMetric={heatmapMetric}
                setHeatmapMetric={setHeatmapMetric}
                onCellClick={handleCellClick}
              />
            )}
          </Card.Body>
        </Card>
      </Container>
    </div>
  );
};

const UserProfileTab = ({ user, riskDistribution = { LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 }, timelineLength = 0 }) => {
  const riskLevelVariants = {
    LOW: 'success',
    MEDIUM: 'warning',
    HIGH: 'danger',
    CRITICAL: 'danger',
  };

  const totalDays = timelineLength > 0 ? timelineLength : (user.total_days || 1);
  const lowPct = ((riskDistribution.LOW / totalDays) * 100).toFixed(1);
  const medPct = ((riskDistribution.MEDIUM / totalDays) * 100).toFixed(1);
  const highPct = ((riskDistribution.HIGH / totalDays) * 100).toFixed(1);
  const critPct = ((riskDistribution.CRITICAL / totalDays) * 100).toFixed(1);

  return (
    <Container className="pt-3">
      <Row className="mb-4 g-3">
        <Col md={6}>
          <Card className="h-100">
            <Card.Header className="bg-card border-bottom d-flex align-items-center">
              <FaUserShield className="me-2 text-primary" />
              <h5 className="mb-0">Account Information</h5>
            </Card.Header>
            <Card.Body>
              <Table className="table table-sm table-borderless mb-0">
                <tbody>
                  <tr>
                    <td className="text-secondary" style={{ width: '40%' }}>User ID</td>
                    <td className="fw-semibold font-mono text-primary">{user.user_id}</td>
                  </tr>
                  <tr>
                    <td className="text-secondary">First Seen</td>
                    <td>{user.first_seen ? format(new Date(user.first_seen), 'MMMM d, yyyy') : 'N/A'}</td>
                  </tr>
                  <tr>
                    <td className="text-secondary">Last Seen</td>
                    <td>{user.last_seen ? format(new Date(user.last_seen), 'MMMM d, yyyy') : 'N/A'}</td>
                  </tr>
                  <tr>
                    <td className="text-secondary">Total Days Observed</td>
                    <td className="fw-semibold font-mono">{user.total_days} days</td>
                  </tr>
                  <tr>
                    <td className="text-secondary">Total Authentications</td>
                    <td className="fw-semibold font-mono">{user.total_auth?.toLocaleString() || 0}</td>
                  </tr>
                  <tr>
                    <td className="text-secondary">Average Daily Auth</td>
                    <td className="fw-semibold font-mono">{user.avg_daily_auth?.toFixed(2) || 0} / day</td>
                  </tr>
                </tbody>
              </Table>
            </Card.Body>
          </Card>
        </Col>
        <Col md={6}>
          <Card className="h-100">
            <Card.Header className="bg-card border-bottom d-flex align-items-center">
              <FaShieldAlt className="me-2 text-primary" />
              <h5 className="mb-0">Risk Assessment Summary</h5>
            </Card.Header>
            <Card.Body>
              <Table className="table table-sm table-borderless mb-3">
                <tbody>
                  <tr>
                    <td className="text-secondary" style={{ width: '50%' }}>Average Risk Score</td>
                    <td className="fw-bold font-mono" style={{
                      fontSize: '1.25rem',
                      color: user.avg_risk_score >= 80 ? '#dc2626' : user.avg_risk_score >= 60 ? '#ea580c' : user.avg_risk_score >= 30 ? '#d97706' : '#16a34a'
                    }}>
                      {user.avg_risk_score?.toFixed(2) || 0} <span className="small text-muted fw-normal">/ 100</span>
                    </td>
                  </tr>
                  <tr>
                    <td className="text-secondary">Maximum Risk Score</td>
                    <td className="fw-semibold font-mono">{user.max_risk_score?.toFixed(2) || 0}</td>
                  </tr>
                  <tr>
                    <td className="text-secondary">Total Anomaly Days</td>
                    <td className="fw-semibold font-mono" style={{ color: user.total_anomaly_days > 0 ? '#dc2626' : 'inherit' }}>
                      {user.total_anomaly_days || 0} days
                    </td>
                  </tr>
                  <tr>
                    <td className="text-secondary">Overall Classification</td>
                    <td>
                      <Badge bg={riskLevelVariants[user.risk_level] || 'secondary'} className="fs-6 px-3 py-1">
                        {user.risk_level}
                      </Badge>
                    </td>
                  </tr>
                </tbody>
              </Table>

              {/* Real Risk Level Progress Bars */}
              <div className="mt-3 pt-3 border-top">
                <h6 className="mb-3 small text-uppercase text-secondary fw-semibold">Observed Days by Risk Band</h6>
                <div className="mb-2">
                  <div className="d-flex justify-content-between small mb-1">
                    <span className="text-secondary">Low Risk (&lt;30)</span>
                    <span className="fw-semibold text-success">{lowPct}% ({riskDistribution.LOW} days)</span>
                  </div>
                  <ProgressBar now={Number(lowPct)} variant="success" style={{ height: '6px', borderRadius: '4px' }} />
                </div>
                <div className="mb-2">
                  <div className="d-flex justify-content-between small mb-1">
                    <span className="text-secondary">Medium Risk (30-59)</span>
                    <span className="fw-semibold text-warning">{medPct}% ({riskDistribution.MEDIUM} days)</span>
                  </div>
                  <ProgressBar now={Number(medPct)} variant="warning" style={{ height: '6px', borderRadius: '4px' }} />
                </div>
                <div className="mb-2">
                  <div className="d-flex justify-content-between small mb-1">
                    <span className="text-secondary">High Risk (60-79)</span>
                    <span className="fw-semibold text-danger">{highPct}% ({riskDistribution.HIGH} days)</span>
                  </div>
                  <ProgressBar now={Number(highPct)} variant="danger" style={{ height: '6px', borderRadius: '4px' }} />
                </div>
                <div>
                  <div className="d-flex justify-content-between small mb-1">
                    <span className="text-secondary">Critical Risk (≥80)</span>
                    <span className="fw-semibold text-danger">{critPct}% ({riskDistribution.CRITICAL} days)</span>
                  </div>
                  <ProgressBar now={Number(critPct)} variant="danger" style={{ height: '6px', borderRadius: '4px', backgroundColor: '#fecaca' }} />
                </div>
              </div>
            </Card.Body>
          </Card>
        </Col>
      </Row>

      <Row>
        <Col md={12}>
          <Card>
            <Card.Header className="bg-card border-bottom d-flex align-items-center">
              <FaClock className="me-2 text-primary" />
              <h5 className="mb-0">Behavioral Baseline Profile</h5>
            </Card.Header>
            <Card.Body className="text-center py-4">
              <p className="display-4 fw-bold font-mono mb-1 text-primary">
                {user.avg_daily_auth?.toFixed(2) || 0}
              </p>
              <p className="text-secondary mb-0">
                average authentications per day • Computed across <strong>{user.total_days}</strong> calendar days of activity in LANL enterprise logs
              </p>
            </Card.Body>
          </Card>
        </Col>
      </Row>
    </Container>
  );
};

const UserTimelineTab = ({ timeline, stats, userId }) => {
  return (
    <Container className="pt-3">
      <Row className="mb-4 g-3">
        <Col md={6}>
          <Card className="h-100">
            <Card.Header className="bg-card border-bottom d-flex align-items-center">
              <FaChartLine className="me-2 text-primary" />
              <h5 className="mb-0">Activity Statistics</h5>
            </Card.Header>
            <Card.Body>
              <Table className="table table-sm table-borderless mb-0">
                <tbody>
                  <tr>
                    <td className="text-secondary" style={{ width: '60%' }}>Total Authentication Events</td>
                    <td className="fw-bold font-mono">{stats.totalAuth.toLocaleString()}</td>
                  </tr>
                  <tr>
                    <td className="text-secondary">Average Daily Authentications</td>
                    <td className="fw-medium font-mono">{(timeline.length > 0 ? stats.totalAuth / timeline.length : 0).toFixed(2)}</td>
                  </tr>
                  <tr>
                    <td className="text-secondary">Anomaly Detection Rate</td>
                    <td className="fw-bold font-mono" style={{ color: stats.anomalyDays > 0 ? '#dc2626' : '#16a34a' }}>
                      {(timeline.length > 0 ? (stats.anomalyDays / timeline.length) * 100 : 0).toFixed(1)}%
                    </td>
                  </tr>
                  <tr>
                    <td className="text-secondary">High Risk Days (≥60)</td>
                    <td className="fw-semibold font-mono" style={{ color: stats.highRiskDays > 0 ? '#ea580c' : 'inherit' }}>
                      {stats.highRiskDays} days
                    </td>
                  </tr>
                  <tr>
                    <td className="text-secondary">Critical Risk Days (≥80)</td>
                    <td className="fw-bold font-mono" style={{ color: stats.criticalRiskDays > 0 ? '#dc2626' : 'inherit' }}>
                      {stats.criticalRiskDays} days
                    </td>
                  </tr>
                </tbody>
              </Table>
            </Card.Body>
          </Card>
        </Col>
        <Col md={6}>
          <Card className="h-100">
            <Card.Header className="bg-card border-bottom d-flex align-items-center">
              <FaExclamationTriangle className="me-2 text-warning" />
              <h5 className="mb-0">Recent Activity Timeline (Last 30 Days)</h5>
            </Card.Header>
            <Card.Body className="p-0" style={{ maxHeight: '400px', overflowY: 'auto' }}>
              {timeline.slice(0, 30).map((day, index) => {
                const dayDate = new Date(day.date);
                const isCrit = (day.risk_score || 0) >= 80;
                const isHigh = (day.risk_score || 0) >= 60;
                const dateParam = day.date ? (day.date.includes('T') ? day.date.split('T')[0] : day.date) : '';
                return (
                  <div key={index} className="d-flex align-items-center justify-content-between p-3 border-bottom" style={{ borderColor: 'var(--border-primary)' }}>
                    <div>
                      <span className="fw-semibold">{format(dayDate, 'MMM d, yyyy')}</span>
                      <span className="text-secondary ms-2 small">({format(dayDate, 'EEE')})</span>
                    </div>
                    <div className="d-flex align-items-center gap-2">
                      <span className="badge bg-light text-dark border">
                        <FaClock className="me-1" /> {day.auth_count || 0} auth
                      </span>
                      <span className={`badge ${isCrit ? 'bg-danger text-white' : isHigh ? 'bg-warning text-dark' : 'bg-success text-white'}`}>
                        Risk: {day.risk_score ? Number(day.risk_score).toFixed(1) : 0}
                      </span>
                      {(day.anomaly_detected || day.is_anomaly) && (
                        <span className="badge bg-danger text-white d-inline-flex align-items-center">
                          <FaExclamationTriangle className="me-1" /> Flagged
                        </span>
                      )}
                      {userId && (
                        <Link
                          to={`/explanations/${userId}/${dateParam}`}
                          className="btn btn-outline-primary btn-sm py-0 px-2"
                          style={{ fontSize: '0.75rem', lineHeight: '1.6' }}
                        >
                          Explain
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
              {timeline.length === 0 && (
                <div className="text-center p-4 text-secondary">
                  <FaChartLine className="mb-2" style={{ fontSize: '2rem', opacity: 0.5 }} />
                  <p className="mb-0">No timeline data available</p>
                </div>
              )}
            </Card.Body>
          </Card>
        </Col>
      </Row>
    </Container>
  );
};

const UserAnalyticsTab = ({ timeline, stats, riskDistribution, heatmapMetric, setHeatmapMetric, userId, onCellClick }) => {
  const dailyData = useMemo(() =>
    timeline.slice(0, 30).map(day => ({
      date: format(new Date(day.date), 'MM/dd'),
      fullDate: day.date,
      auth: day.auth_count || 0,
      auth_count: day.auth_count || 0,
      risk: day.risk_score || 0,
      risk_score: day.risk_score || 0,
      anomaly: day.anomaly_detected || day.is_anomaly ? 1 : 0,
      anomaly_detected: Boolean(day.anomaly_detected || day.is_anomaly),
    })).reverse(),
  [timeline]);

  return (
    <Container className="pt-3">
      <Row className="mb-4 g-3">
        <Col xl={6} lg={6}>
          <Card className="h-100">
            <Card.Header className="bg-card border-bottom d-flex align-items-center">
              <FaChartLine className="me-2 text-primary" />
              <h5 className="mb-0">Authentication Volume Trend</h5>
            </Card.Header>
            <Card.Body className="p-0" style={{ height: '350px' }}>
              <UserActivityChart
                data={dailyData}
                height="350px"
                showAuthVolume={true}
                showRiskScore={false}
                showAnomalies={true}
                aria-label="Daily authentication volume and anomaly markers for the last 30 days"
              />
            </Card.Body>
          </Card>
        </Col>
        <Col xl={6} lg={6}>
          <Card className="h-100">
            <Card.Header className="bg-card border-bottom d-flex align-items-center">
              <FaShieldAlt className="me-2 text-primary" />
              <h5 className="mb-0">Risk Score Trend</h5>
            </Card.Header>
            <Card.Body className="p-0" style={{ height: '350px' }}>
              <UserActivityChart
                data={dailyData}
                height="350px"
                showAuthVolume={false}
                showRiskScore={true}
                showAnomalies={true}
                aria-label="Daily risk score trend with anomaly markers for the last 30 days"
              />
            </Card.Body>
          </Card>
        </Col>
      </Row>

      {/* Risk Level Distribution */}
      <Row className="mb-4">
        <Col md={12}>
          <Card>
            <Card.Header className="bg-card border-bottom d-flex align-items-center">
              <FaExclamationTriangle className="me-2 text-primary" />
              <h5 className="mb-0">Risk Level Distribution</h5>
            </Card.Header>
            <Card.Body className="p-0" style={{ height: '280px' }}>
              <RiskDistributionChart
                data={riskDistribution}
                height="280px"
                variant="bar"
                showLegend={false}
                showPercentages={true}
                aria-label="Risk level distribution for this user over the last 90 days"
              />
            </Card.Body>
          </Card>
        </Col>
      </Row>

      {/* User Activity Heatmap - Full Width */}
      <Row className="mb-4">
        <Col md={12}>
          <Card>
            <Card.Header className="d-flex justify-content-between align-items-center bg-card border-bottom">
              <h5 className="mb-0"><FaChartLine className="me-2 text-primary" /> Activity Heatmap</h5>
              <div className="btn-group btn-group-sm" role="group">
                {['auth_count', 'risk_score', 'anomaly'].map(metric => (
                  <Button
                    key={metric}
                    variant={heatmapMetric === metric ? 'primary' : 'outline-secondary'}
                    size="sm"
                    onClick={() => setHeatmapMetric(metric)}
                  >
                    {metric === 'auth_count' ? 'Auth' : metric === 'risk_score' ? 'Risk' : 'Anomalies'}
                  </Button>
                ))}
              </div>
            </Card.Header>
            <Card.Body className="p-0" style={{ minHeight: '480px' }}>
              <UserActivityHeatmap
                data={timeline}
                height="480px"
                metric={heatmapMetric}
                colorScheme={heatmapMetric === 'risk_score' ? 'red' : heatmapMetric === 'anomaly' ? 'purple' : 'blue'}
                aria-label="Calendar heatmap showing daily activity for this user"
                onCellClick={onCellClick}
              />
            </Card.Body>
          </Card>
        </Col>
      </Row>

      <Row>
        <Col md={12}>
          <Card>
            <Card.Header className="bg-card border-bottom d-flex align-items-center">
              <FaClock className="me-2 text-primary" />
              <h5 className="mb-0">Daily Activity Breakdown (Recent 30 Days)</h5>
            </Card.Header>
            <Card.Body className="p-0">
              <div className="table-responsive">
                <Table className="table table-hover align-middle mb-0">
                  <thead className="table-light">
                    <tr>
                      <th className="ps-3">Date</th>
                      <th className="text-center">Auth Count</th>
                      <th className="text-center">Risk Score</th>
                      <th className="text-center">Risk Level</th>
                      <th className="text-center">Anomaly Flag</th>
                      <th className="text-center pe-3">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dailyData.map((day, index) => {
                      const isAnomaly = Boolean(day.anomaly_detected || day.anomaly);
                      const riskLevel = day.risk_score >= 80 ? 'CRITICAL' : day.risk_score >= 60 ? 'HIGH' : day.risk_score >= 30 ? 'MEDIUM' : 'LOW';
                      const badgeBg = riskLevel === 'CRITICAL' ? 'danger' : riskLevel === 'HIGH' ? 'warning' : riskLevel === 'MEDIUM' ? 'info' : 'success';
                      const dateParam = day.fullDate ? (day.fullDate.includes('T') ? day.fullDate.split('T')[0] : day.fullDate) : day.date;
                      return (
                        <tr key={index}>
                          <td className="ps-3 fw-medium">{day.date}</td>
                          <td className="text-center font-mono">{day.auth_count}</td>
                          <td className="text-center font-mono fw-bold" style={{
                            color: day.risk_score >= 80 ? '#dc2626' : day.risk_score >= 60 ? '#ea580c' : day.risk_score >= 30 ? '#d97706' : '#16a34a'
                          }}>
                            {Number(day.risk_score).toFixed(1)}
                          </td>
                          <td className="text-center">
                            <span className={`badge bg-${badgeBg}`}>
                              {riskLevel}
                            </span>
                          </td>
                          <td className="text-center">
                            {isAnomaly ? (
                              <span className="badge bg-danger text-white">
                                <FaExclamationTriangle className="me-1" /> Yes
                              </span>
                            ) : (
                              <span className="badge bg-success text-white">
                                <FaShieldAlt className="me-1" /> Normal
                              </span>
                            )}
                          </td>
                          <td className="text-center pe-3">
                            {userId && (
                              <Link
                                to={`/explanations/${userId}/${dateParam}`}
                                className="btn btn-outline-primary btn-sm py-0 px-2"
                                style={{ fontSize: '0.75rem', lineHeight: '1.6' }}
                              >
                                Explain
                              </Link>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {dailyData.length === 0 && (
                      <tr>
                        <td colSpan="6" className="text-center text-secondary py-4">
                          No daily activity data available
                        </td>
                      </tr>
                    )}
                  </tbody>
                </Table>
              </div>
            </Card.Body>
          </Card>
        </Col>
      </Row>
    </Container>
  );
};

const UserHeatmapTab = ({ timeline, heatmapMetric, setHeatmapMetric, onCellClick }) => {
  return (
    <Container className="pt-3">
      <Row className="mb-4">
        <Col md={8}>
          <h5 className="mb-1">Activity Heatmap</h5>
          <p className="text-secondary mb-0">Calendar view of daily activity intensity over the observation period</p>
        </Col>
        <Col md={4} className="text-md-end">
          <div className="btn-group btn-group-sm" role="group">
            {['auth_count', 'risk_score', 'anomaly'].map(metric => (
              <Button
                key={metric}
                variant={heatmapMetric === metric ? 'primary' : 'outline-secondary'}
                onClick={() => setHeatmapMetric(metric)}
              >
                {metric === 'auth_count' ? 'Auth Volume' : metric === 'risk_score' ? 'Risk Score' : 'Anomalies'}
              </Button>
            ))}
          </div>
        </Col>
      </Row>
      <Row>
        <Col md={12}>
          <Card className="h-100">
            <Card.Body className="p-0" style={{ minHeight: '520px' }}>
              <UserActivityHeatmap
                data={timeline}
                height="520px"
                metric={heatmapMetric}
                colorScheme={heatmapMetric === 'risk_score' ? 'red' : heatmapMetric === 'anomaly' ? 'purple' : 'blue'}
                aria-label="Calendar heatmap showing daily activity intensity for this user"
                onCellClick={onCellClick}
              />
            </Card.Body>
          </Card>
        </Col>
      </Row>
    </Container>
  );
};

export default UserDetailPage;