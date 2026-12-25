import React, { useState } from 'react';
import { Navbar as BSNavbar, Nav, Container, Dropdown, Button, Badge } from 'react-bootstrap';
import { Link, useLocation } from 'react-router-dom';
import { FaHome, FaUsers, FaExclamationTriangle, FaFileAlt, FaCog, FaBars, FaTimes, FaBell, FaUserShield, FaShieldAlt } from 'react-icons/fa';
import { CHART_COLORS } from '../charts';
import PropTypes from 'prop-types';

const Navbar = ({
  user = null,
  onThemeToggle,
  onLogout,
  notifications = [],
  className = '',
}) => {
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notificationOpen, setNotificationOpen] = useState(false);

  const navItems = [
    { path: '/', label: 'Dashboard', icon: FaHome, exact: true },
    { path: '/users', label: 'Users', icon: FaUsers },
    { path: '/anomalies', label: 'Anomalies', icon: FaExclamationTriangle },
    { path: '/explanations', label: 'Explanations', icon: FaFileAlt },
    { path: '/models', label: 'Models', icon: FaCog },
  ];

  const isActive = (path, exact = false) => {
    if (exact) return location.pathname === path;
    if (path === '/') return location.pathname === '/';
    return location.pathname === path || location.pathname.startsWith(path + '/');
  };

  const unreadCount = notifications.filter(n => !n.read).length;

  return (
    <BSNavbar
      className={`soc-navbar ${className}`}
      bg="light"
      variant="light"
      expand="lg"
      style={{
        backgroundColor: '#ffffff',
        borderBottom: '1px solid var(--border-primary)',
        boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.04)',
        padding: '0.65rem var(--space-md)',
      }}
    >
      <Container fluid>
        {/* Brand */}
        <Link to="/" className="navbar-brand d-flex align-items-center" style={{ textDecoration: 'none', padding: '0' }}>
          <div className="brand-icon me-2" style={{
            width: '42px',
            height: '42px',
            borderRadius: '11px',
            background: 'linear-gradient(135deg, #0284c7 0%, #2563eb 50%, #7c3aed 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 3px 10px rgba(37, 99, 235, 0.3)',
            flexShrink: 0,
          }}>
            <FaShieldAlt style={{ color: '#ffffff', fontSize: '1.25rem' }} />
          </div>
          <div className="d-flex flex-column justify-content-center">
            <div className="d-flex align-items-center gap-2">
              <span className="brand-text fw-bold" style={{
                fontSize: '1.35rem',
                fontWeight: 800,
                color: '#0f172a',
                letterSpacing: '-0.025em',
                lineHeight: 1.1,
              }}>
                Behavioral<span style={{ color: 'var(--accent-blue)' }}>Shield</span>
              </span>
              <span className="badge bg-primary-subtle text-primary border border-primary-subtle px-1 py-0 fw-bold" style={{ fontSize: '0.65rem', letterSpacing: '0.04em' }}>
                UEBA
              </span>
            </div>
            <span style={{ fontSize: '0.68rem', letterSpacing: '0.06em', textTransform: 'uppercase', color: '#64748b', fontWeight: 600 }}>
              Cyber Defense & Anomaly Intelligence
            </span>
          </div>
        </Link>

        {/* Mobile Menu Toggle */}
        <Button
          className="d-lg-none ms-auto"
          variant="light"
          style={{ color: 'var(--text-primary)', background: 'var(--bg-tertiary)', border: '1px solid var(--border-primary)' }}
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={mobileMenuOpen}
        >
          {mobileMenuOpen ? <FaTimes /> : <FaBars />}
        </Button>

        {/* Desktop Navigation */}
        <div className={`collapse navbar-collapse ${mobileMenuOpen ? 'show' : ''}`} id="navbarNav">
          <Nav className="me-auto ms-lg-3 gap-1" navbar>
            {navItems.map(item => {
              const active = isActive(item.path, item.exact);
              return (
                <Nav.Link
                  key={item.path}
                  as={Link}
                  to={item.path}
                  className={`nav-link ${active ? 'active' : ''}`}
                  style={{
                    color: active ? 'var(--accent-blue)' : 'var(--text-secondary)',
                    fontWeight: active ? 600 : 500,
                    backgroundColor: active ? 'var(--accent-blue-muted)' : 'transparent',
                    padding: '0.45rem 0.9rem',
                    borderRadius: 'var(--radius-md)',
                    transition: 'all var(--transition-fast)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '0.875rem',
                    border: active ? '1px solid rgba(37, 99, 235, 0.2)' : '1px solid transparent',
                  }}
                  onMouseEnter={(e) => {
                    if (!isActive(item.path, item.exact)) {
                      e.currentTarget.style.color = 'var(--text-primary)';
                      e.currentTarget.style.backgroundColor = 'var(--bg-hover)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!isActive(item.path, item.exact)) {
                      e.currentTarget.style.color = 'var(--text-secondary)';
                      e.currentTarget.style.backgroundColor = 'transparent';
                    }
                  }}
                >
                  <item.icon style={{ fontSize: '0.95rem' }} />
                  {item.label}
                </Nav.Link>
              );
            })}
          </Nav>

          {/* Right Side Actions */}
          <Nav className="ms-auto d-flex align-items-center gap-2" navbar>
            {/* System Status Pill */}
            <div className="d-none d-md-flex align-items-center gap-2 px-3 py-1 rounded-pill shadow-xs" style={{
              background: '#f0fdf4',
              border: '1px solid rgba(22, 163, 74, 0.25)',
              fontSize: '0.75rem',
              color: '#15803d',
              fontWeight: 600,
            }}>
              <span className="status-dot-pulse" />
              SOC Active
            </div>

            {/* Notifications */}
            {notifications.length > 0 && (
              <Dropdown>
                <Button
                  variant="ghost"
                  size="sm"
                  id="notification-dropdown"
                  style={{
                    color: unreadCount > 0 ? CHART_COLORS.high : 'var(--text-secondary)',
                    background: 'transparent',
                    border: '1px solid var(--border-primary)',
                    padding: '0.375rem 0.75rem',
                    position: 'relative',
                  }}
                  onClick={() => setNotificationOpen(!notificationOpen)}
                  aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
                >
                  <FaBell />
                  {unreadCount > 0 && (
                    <span className="notification-badge" style={{
                      position: 'absolute',
                      top: '-2px',
                      right: '-2px',
                      background: CHART_COLORS.high,
                      color: 'var(--text-inverse)',
                      fontSize: '0.625rem',
                      fontWeight: 700,
                      minWidth: '16px',
                      height: '16px',
                      borderRadius: '8px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '0 4px',
                    }}>
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </Button>
                <Dropdown.Menu
                  show={notificationOpen}
                  onClose={() => setNotificationOpen(false)}
                  style={{
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-primary)',
                    boxShadow: 'var(--shadow-lg)',
                    minWidth: '320px',
                    maxWidth: '400px',
                    right: 0,
                    left: 'auto',
                  }}
                >
                  <Dropdown.Header className="d-flex justify-content-between align-items-center" style={{ borderBottom: '1px solid var(--border-primary)' }}>
                    <span className="fw-bold">Notifications</span>
                    {unreadCount > 0 && (
                      <Badge variant="danger">{unreadCount} unread</Badge>
                    )}
                  </Dropdown.Header>
                  {notifications.slice(0, 5).map((notif, i) => (
                    <Dropdown.Item
                      key={i}
                      className={`d-flex align-items-start gap-2 p-2 ${!notif.read ? 'unread' : ''}`}
                      style={{
                        background: notif.read ? 'transparent' : 'var(--accent-blue-muted)',
                        color: 'var(--text-primary)',
                        borderBottom: i < notifications.length - 1 ? '1px solid var(--border-primary)' : 'none',
                      }}
                      onClick={() => { if (notif.onClick) notif.onClick(); setNotificationOpen(false); }}
                    >
                      <div className="flex-grow-1" style={{ minWidth: 0 }}>
                        <div className="fw-medium small">{notif.title}</div>
                        <div className="text-secondary small text-truncate-1">{notif.message}</div>
                        <div className="text-muted xs" style={{ fontSize: '0.625rem' }}>{notif.time}</div>
                      </div>
                      {!notif.read && (
                        <span className="flex-shrink-0" style={{
                          width: '8px',
                          height: '8px',
                          borderRadius: '50%',
                          background: CHART_COLORS.high,
                          marginTop: '4px',
                        }} />
                      )}
                    </Dropdown.Item>
                  ))}
                  {notifications.length > 5 && (
                    <Dropdown.Divider />
                  )}
                  <Dropdown.Item
                    className="text-center text-primary"
                    onClick={() => { /* navigate to notifications page */ setNotificationOpen(false); }}
                  >
                    View all notifications
                  </Dropdown.Item>
                </Dropdown.Menu>
              </Dropdown>
            )}

            {/* User Menu */}
            {user && (
              <Dropdown>
                <Button
                  variant="ghost"
                  size="sm"
                  id="user-dropdown"
                  className="d-flex align-items-center gap-2"
                  style={{
                    color: 'var(--text-primary)',
                    background: 'transparent',
                    border: '1px solid var(--border-primary)',
                    padding: '0.375rem 0.75rem',
                  }}
                >
                  <div className="user-avatar" style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '50%',
                    background: 'linear-gradient(135deg, var(--accent-blue), var(--accent-purple))',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--text-inverse)',
                    fontWeight: 600,
                    fontSize: '0.75rem',
                  }}>
                    {user.name?.charAt(0).toUpperCase() || user.email?.charAt(0).toUpperCase() || 'U'}
                  </div>
                  <span className="d-none d-md-inline" style={{ fontSize: '0.875rem' }}>
                    {user.name || user.email || 'User'}
                  </span>
                </Button>
                <Dropdown.Menu
                  style={{
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-primary)',
                    boxShadow: 'var(--shadow-lg)',
                    right: 0,
                    left: 'auto',
                  }}
                >
                  <Dropdown.Item.Text className="text-secondary small px-3 py-2">
                    {user.email}
                  </Dropdown.Item.Text>
                  <Dropdown.Divider />
                  <Dropdown.Item
                    className="d-flex align-items-center gap-2"
                    onClick={() => { /* navigate to profile */ }}
                  >
                    <FaUserShield style={{ fontSize: '0.875rem' }} />
                    Profile
                  </Dropdown.Item>
                  <Dropdown.Item
                    className="d-flex align-items-center gap-2"
                    onClick={() => { /* navigate to settings */ }}
                  >
                    <FaCog style={{ fontSize: '0.875rem' }} />
                    Settings
                  </Dropdown.Item>
                  <Dropdown.Divider />
                  <Dropdown.Item
                    className="d-flex align-items-center gap-2 text-danger"
                    onClick={onLogout}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                      <polyline points="16 17 21 12 16 7"></polyline>
                      <line x1="21" y1="12" x2="9" y2="12"></line>
                    </svg>
                    Logout
                  </Dropdown.Item>
                </Dropdown.Menu>
              </Dropdown>
            )}
          </Nav>
        </div>
      </Container>
    </BSNavbar>
  );
};

Navbar.propTypes = {
  user: PropTypes.shape({
    name: PropTypes.string,
    email: PropTypes.string,
  }),
  onThemeToggle: PropTypes.func,
  onLogout: PropTypes.func,
  notifications: PropTypes.arrayOf(PropTypes.shape({
    id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    title: PropTypes.string,
    message: PropTypes.string,
    time: PropTypes.string,
    read: PropTypes.bool,
    onClick: PropTypes.func,
  })),
  className: PropTypes.string,
};


export default Navbar;