import React, { useEffect, useState, useCallback } from 'react';
import { Container, Row, Col, Button, Spinner, Alert } from 'react-bootstrap';
import { Link, useNavigate } from 'react-router-dom';
import { FaSyncAlt, FaEye, FaExclamationTriangle, FaShieldAlt, FaUsers } from 'react-icons/fa';
import apiService from '../services/api';
import { Navbar } from '../components/layout';
import { DataTable } from '../components/ui';

const UsersPage = () => {
  const navigate = useNavigate();
  const [users, setUsers] = useState([]);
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
      minWidth: '140px',
      render: (value, row) => (
        <Link to={`/users/${value}`} className="fw-medium text-primary" style={{ textDecoration: 'none', display: 'block' }}>
          {value}
        </Link>
      ),
    },
    {
      field: 'first_seen',
      header: 'First Seen',
      type: 'date',
      sortable: true,
      filterable: true,
      filterType: 'date',
      minWidth: '110px',
      align: 'center',
    },
    {
      field: 'last_seen',
      header: 'Last Seen',
      type: 'date',
      sortable: true,
      filterable: true,
      filterType: 'date',
      minWidth: '110px',
      align: 'center',
    },
    {
      field: 'total_days',
      header: 'Days',
      type: 'number',
      sortable: true,
      filterable: true,
      filterType: 'number',
      minWidth: '80px',
      align: 'center',
    },
    {
      field: 'avg_daily_auth',
      header: 'Avg Auth/Day',
      type: 'number',
      sortable: true,
      filterable: true,
      filterType: 'number',
      minWidth: '100px',
      align: 'center',
      numberFormat: { minimumFractionDigits: 2, maximumFractionDigits: 2 },
    },
    {
      field: 'avg_risk_score',
      header: 'Avg Risk',
      type: 'number',
      sortable: true,
      filterable: true,
      filterType: 'number',
      minWidth: '90px',
      align: 'center',
      numberFormat: { minimumFractionDigits: 2, maximumFractionDigits: 2 },
      render: (value) => (
        <span style={{
          fontFamily: 'var(--font-mono)',
          fontWeight: value >= 60 ? 700 : 500,
          color: value >= 80 ? '#ff2e63' : value >= 60 ? '#f85149' : value >= 30 ? '#d29922' : '#3fb950',
          display: 'block'
        }}>
          {Number(value).toFixed(2)}
        </span>
      ),
    },
    {
      field: 'max_risk_score',
      header: 'Max Risk',
      type: 'number',
      sortable: true,
      filterable: true,
      filterType: 'number',
      minWidth: '90px',
      align: 'center',
      numberFormat: { minimumFractionDigits: 2, maximumFractionDigits: 2 },
      render: (value) => (
        <span style={{
          fontFamily: 'var(--font-mono)',
          fontWeight: value >= 60 ? 700 : 500,
          color: value >= 80 ? '#ff2e63' : value >= 60 ? '#f85149' : value >= 30 ? '#d29922' : '#3fb950',
          display: 'block'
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
      minWidth: '90px',
      align: 'center',
    },
    {
      field: 'total_anomaly_days',
      header: 'Anomaly Days',
      type: 'number',
      sortable: true,
      filterable: true,
      filterType: 'number',
      minWidth: '100px',
      align: 'center',
      render: (value) => (
        <span style={{
          fontFamily: 'var(--font-mono)',
          fontWeight: value > 0 ? 600 : 400,
          color: value > 0 ? '#f85149' : 'var(--text-secondary)',
          display: 'block'
        }}>
          {value}
        </span>
      ),
    },
  ];

  const rowActions = [
    {
      label: 'View Details',
      icon: <FaEye />,
      variant: 'outline-primary',
      onClick: (row) => navigate(`/users/${row.user_id}`),
    },
    {
      label: 'Explain',
      icon: <FaShieldAlt />,
      variant: 'outline-info',
      onClick: (row) => {
        const d = row.last_seen ? (row.last_seen.includes('T') ? row.last_seen.split('T')[0] : row.last_seen) : '';
        navigate(d ? `/explanations/${row.user_id}/${d}` : `/explanations/${row.user_id}`);
      },
    },
  ];

  const loadUsers = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await apiService.getUsers({ limit: 1000 });
      setUsers(response.data || []);
    } catch (err) {
      console.error('Failed to load users:', err);
      setError('Failed to load users');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadUsers();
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
                <p className="text-secondary mt-3 mb-0">Loading users...</p>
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
              <span className="badge bg-primary-subtle text-primary border border-primary-subtle px-2 py-1 fw-bold font-mono" style={{ fontSize: '0.72rem', letterSpacing: '0.06em' }}>
                <FaUsers className="me-1" /> IDENTITY INVENTORY
              </span>
            </div>
            <h1 className="h3 mb-1 fw-bold">User Identity & Entity Directory</h1>
            <p className="text-secondary mb-0">{users.length} human accounts monitored • Baseline profiling & risk assessment</p>
          </Col>
          <Col md={4} className="mt-3 mt-md-0">
            <div className="d-flex justify-content-md-end align-items-center">
              <Button variant="outline-primary" size="sm" onClick={handleRefresh} disabled={refreshing} className="shadow-xs d-flex align-items-center">
                <FaSyncAlt className={`me-1 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            </div>
          </Col>
        </Row>

        {/* Data Table */}
        <DataTable
          columns={columns}
          data={users}
          keyField="user_id"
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
          emptyMessage="No users found matching the current filters"
          aria-label="User monitoring table with risk scores and anomaly counts"
          className="datatable-page"
        />
      </Container>
    </div>
  );
};

export default UsersPage;