import React, { useEffect, useState, useCallback } from 'react';
import { Container, Row, Col, Button, Spinner, Alert, Dropdown, ButtonGroup } from 'react-bootstrap';
import { Link, useNavigate } from 'react-router-dom';
import { FaSyncAlt, FaEye, FaExclamationTriangle, FaCheckCircle, FaUser, FaFilter } from 'react-icons/fa';
import apiService from '../services/api';
import { Navbar } from '../components/layout';
import { DataTable, StatCard } from '../components/ui';

const AnomaliesPage = () => {
  const navigate = useNavigate();
  const [anomalies, setAnomalies] = useState([]);
  const [totalHistorical, setTotalHistorical] = useState(null);
  const [daysFilter, setDaysFilter] = useState(90);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const columns = [
    {
      field: 'user_id',
      header: 'User ID',
      type: 'text',
      sortable: true,
      filterable: true,
      filterType: 'text',
      minWidth: '150px',
      render: (value, row) => (
        <Link to={`/users/${value}`} className="fw-medium text-primary" style={{ textDecoration: 'none', display: 'block' }}>
          {value}
        </Link>
      ),
    },
    {
      field: 'date',
      header: 'Date',
      type: 'date',
      sortable: true,
      filterable: true,
      filterType: 'date',
      minWidth: '120px',
      align: 'center',
    },
    {
      field: 'risk_score',
      header: 'Risk Score',
      type: 'number',
      sortable: true,
      filterable: true,
      filterType: 'number',
      minWidth: '100px',
      align: 'center',
      numberFormat: { minimumFractionDigits: 2, maximumFractionDigits: 2 },
      render: (value) => (
        <span style={{
          fontFamily: 'var(--font-mono)',
          fontWeight: value >= 60 ? 700 : 500,
          color: value >= 80 ? '#ff2e63' : value >= 60 ? '#f85149' : value >= 30 ? '#d29922' : '#3fb950'
        }}>
          {Number(value).toFixed(2)}
        </span>
      ),
    },
    {
      field: 'risk_level',
      header: 'Risk Level',
      type: 'risk',
      sortable: true,
      filterable: true,
      filterType: 'select',
      filterOptions: [
        { value: 'LOW', label: 'Low' },
        { value: 'MEDIUM', label: 'Medium' },
        { value: 'HIGH', label: 'High' },
        { value: 'CRITICAL', label: 'Critical' },
      ],
      minWidth: '100px',
      align: 'center',
    },
    {
      field: 'anomaly_score',
      header: 'Anomaly Score',
      type: 'number',
      sortable: true,
      filterable: true,
      filterType: 'number',
      minWidth: '110px',
      align: 'center',
      numberFormat: { minimumFractionDigits: 3, maximumFractionDigits: 3 },
    },
    {
      field: 'explanation',
      header: 'Explanation',
      type: 'text',
      sortable: false,
      filterable: false,
      minWidth: '200px',
      render: (value) => (
        <span className="text-truncate-1" style={{ maxWidth: '250px', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {value || 'No explanation available'}
        </span>
      ),
    },
  ];

  const rowActions = [
    {
      label: 'View Explanation',
      icon: <FaEye />,
      variant: 'outline-info',
      onClick: (row) => {
        const d = row.date ? (row.date.includes('T') ? row.date.split('T')[0] : row.date) : '';
        navigate(`/explanations/${row.user_id}/${d}`);
      },
    },
    {
      label: 'User Profile',
      icon: <FaUser />,
      variant: 'outline-primary',
      onClick: (row) => navigate(`/users/${row.user_id}`),
    },
  ];

  const loadAnomalies = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [filteredResp, allResp] = await Promise.all([
        apiService.getAnomalies({ limit: 500, days: daysFilter }),
        daysFilter === 0 ? Promise.resolve(null) : apiService.getAnomalies({ limit: 500, days: 0 }),
      ]);
      const rawData = filteredResp.data || [];
      const keyedData = rawData.map((item, idx) => ({
        ...item,
        row_id: item.id || `${item.user_id}_${item.date}_${idx}`,
      }));
      setAnomalies(keyedData);
      if (daysFilter === 0) {
        setTotalHistorical(keyedData.length);
      } else if (allResp?.data) {
        setTotalHistorical(allResp.data.length);
      }
    } catch (err) {
      console.error('Failed to load anomalies:', err);
      setError('Failed to load anomalies');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [daysFilter]);

  useEffect(() => {
    loadAnomalies();
  }, [loadAnomalies]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadAnomalies();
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
                <p className="text-secondary mt-3 mb-0">Loading anomalies...</p>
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

  return (
    <div className="page-container">
      <Navbar />

      <Container fluid className="py-4">
        {/* Header */}
        <Row className="mb-4 align-items-center g-3">
          <Col md={8}>
            <div className="d-flex align-items-center gap-2 mb-1">
              <span className="badge bg-danger-subtle text-danger border border-danger-subtle px-2 py-1 fw-bold font-mono" style={{ fontSize: '0.72rem', letterSpacing: '0.06em' }}>
                <FaExclamationTriangle className="me-1" /> ACTIVE ANOMALIES
              </span>
            </div>
            <h1 className="h3 mb-1 fw-bold">Anomaly Detection & Incident Queue</h1>
            <p className="text-secondary mb-0">
              {daysFilter === 0
                ? `${anomalies.length} total historical anomalies (All Time)`
                : `${anomalies.length} anomalies in Last ${daysFilter} Days${totalHistorical !== null ? ` (${totalHistorical} total historical anomalies)` : ''}`}
            </p>
          </Col>
          <Col md={4} className="mt-3 mt-md-0">
            <div className="d-flex gap-2 justify-content-md-end align-items-center flex-wrap">
              <Dropdown as={ButtonGroup} onSelect={(val) => setDaysFilter(Number(val))}>
                <Dropdown.Toggle variant="outline-secondary" size="sm" id="anomalies-timerange-dropdown" className="shadow-xs d-flex align-items-center">
                  <FaFilter className="me-1" />
                  {daysFilter === 0 ? 'All Time' : `Last ${daysFilter} Days`}
                </Dropdown.Toggle>
                <Dropdown.Menu align="end">
                  <Dropdown.Item eventKey="0" active={daysFilter === 0}>All Time (All Historical)</Dropdown.Item>
                  <Dropdown.Item eventKey="90" active={daysFilter === 90}>Last 90 Days</Dropdown.Item>
                  <Dropdown.Item eventKey="30" active={daysFilter === 30}>Last 30 Days</Dropdown.Item>
                  <Dropdown.Item eventKey="7" active={daysFilter === 7}>Last 7 Days</Dropdown.Item>
                </Dropdown.Menu>
              </Dropdown>
              <Button variant="outline-primary" size="sm" onClick={handleRefresh} disabled={refreshing} className="shadow-xs d-flex align-items-center">
                <FaSyncAlt className={`me-1 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            </div>
          </Col>
        </Row>

        {/* Summary Cards - using StatCard components for consistent styling */}
        <Row className="mb-4 g-3">
          <Col xs={12} sm={6} md={3}>
            <StatCard
              title="Critical"
              value={anomalies.filter(a => a.risk_level === 'CRITICAL').length}
              variant="risk-critical"
              icon={<FaExclamationTriangle />}
            />
          </Col>
          <Col xs={12} sm={6} md={3}>
            <StatCard
              title="High"
              value={anomalies.filter(a => a.risk_level === 'HIGH').length}
              variant="risk-high"
              icon={<FaExclamationTriangle />}
            />
          </Col>
          <Col xs={12} sm={6} md={3}>
            <StatCard
              title="Medium"
              value={anomalies.filter(a => a.risk_level === 'MEDIUM').length}
              variant="risk-warning"
              icon={<FaExclamationTriangle />}
            />
          </Col>
          <Col xs={12} sm={6} md={3}>
            <StatCard
              title="Low"
              value={anomalies.filter(a => a.risk_level === 'LOW').length}
              variant="risk-low"
              icon={<FaCheckCircle />}
            />
          </Col>
        </Row>

        {/* Data Table */}
        <DataTable
          columns={columns}
          data={anomalies}
          keyField="row_id"
          sortable={true}
          filterable={true}
          searchable={true}
          pagination={true}
          pageSize={25}
          pageSizeOptions={[10, 25, 50, 100]}
          exportable={true}
          columnVisibility={true}
          rowActions={rowActions}
          loading={false}
          emptyMessage="No anomalies found matching the current filters"
          aria-label="Anomaly detection table with risk scores and explanations"
          className="datatable-page"
        />
      </Container>
    </div>
  );
};

export default AnomaliesPage;