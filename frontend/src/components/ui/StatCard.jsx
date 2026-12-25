import React from 'react';
import PropTypes from 'prop-types';
import { Card } from 'react-bootstrap';
import { CHART_COLORS } from '../charts';

/**
 * StatCard - KPI metric card with trend indicator
 */
const StatCard = ({
  title,
  value,
  trend,
  trendLabel,
  icon,
  iconColor = 'primary',
  variant = 'default', // 'default' | 'primary' | 'risk-low' | 'risk-medium' | 'risk-high' | 'risk-critical'
  loading = false,
  onClick,
  children,
  className = '',
  'aria-label': ariaLabel,
}) => {
  const variantStyles = {
    default: {
      borderColor: 'var(--border-primary)',
      headerBg: 'var(--bg-tertiary)',
      iconBg: 'var(--accent-blue-muted)',
      iconColor: CHART_COLORS.primary,
    },
    primary: {
      borderColor: CHART_COLORS.primary,
      headerBg: CHART_COLORS.primaryMuted,
      iconBg: CHART_COLORS.primaryMuted,
      iconColor: CHART_COLORS.primary,
    },
    'risk-low': {
      borderColor: CHART_COLORS.low,
      headerBg: CHART_COLORS.lowMuted,
      iconBg: CHART_COLORS.lowMuted,
      iconColor: CHART_COLORS.low,
    },
    'risk-medium': {
      borderColor: CHART_COLORS.medium,
      headerBg: CHART_COLORS.mediumMuted,
      iconBg: CHART_COLORS.mediumMuted,
      iconColor: CHART_COLORS.medium,
    },
    'risk-high': {
      borderColor: CHART_COLORS.high,
      headerBg: CHART_COLORS.highMuted,
      iconBg: CHART_COLORS.highMuted,
      iconColor: CHART_COLORS.high,
    },
    'risk-critical': {
      borderColor: CHART_COLORS.critical,
      headerBg: CHART_COLORS.criticalMuted,
      iconBg: CHART_COLORS.criticalMuted,
      iconColor: CHART_COLORS.critical,
    },
  };

  const style = variantStyles[variant] || variantStyles.default;

  const cardStyle = {
    borderColor: 'var(--border-primary)',
    borderTop: `3px solid ${style.borderColor}`,
    borderRadius: '10px',
    boxShadow: '0 1px 3px rgba(15, 23, 42, 0.05)',
    transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
    cursor: onClick ? 'pointer' : 'default',
  };

  const iconStyle = {
    background: style.iconBg,
    color: style.iconColor,
    width: '44px',
    height: '44px',
    borderRadius: '10px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    fontSize: '1.25rem',
  };

  const trendColor = trend > 0 ? CHART_COLORS.high : trend < 0 ? CHART_COLORS.low : CHART_COLORS.text;
  const trendIcon = trend > 0 ? '▲' : trend < 0 ? '▼' : '●';

  if (loading) {
    return (
      <Card className={`stat-card ${className}`} style={cardStyle} aria-busy="true" aria-label={ariaLabel || `Loading ${title}`}>
        <Card.Body className="d-flex align-items-center">
          <div className="skeleton-loader me-3" style={{ width: '48px', height: '48px', borderRadius: '12px' }} />
          <div className="flex-grow-1">
            <div className="skeleton-loader" style={{ height: '12px', width: '60%', borderRadius: '4px', marginBottom: '8px' }} />
            <div className="skeleton-loader" style={{ height: '28px', width: '40%', borderRadius: '4px' }} />
          </div>
        </Card.Body>
      </Card>
    );
  }

  return (
    <Card
      className={`stat-card ${className}`}
      style={cardStyle}
      onClick={onClick}
      onKeyDown={(e) => { if (onClick && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onClick(); }}}
      tabIndex={onClick ? 0 : undefined}
      role={onClick ? 'button' : undefined}
      aria-label={ariaLabel || title}
    >
      <Card.Body className="d-flex align-items-start">
        <div className="stat-icon me-3" style={iconStyle}>
          {React.isValidElement(icon)
            ? icon
            : typeof icon === 'function'
            ? React.createElement(icon, { size: 20 })
            : icon || (
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 20V10"></path>
                  <path d="M12 20V4"></path>
                  <path d="M6 20V16"></path>
                </svg>
              )}
        </div>
        <div className="flex-grow-1 min-w-0">
          <div className="stat-title" style={{
            fontSize: '0.75rem',
            fontWeight: 600,
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            color: 'var(--text-secondary)',
            marginBottom: '4px',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}>
            {title}
          </div>
          <div className="stat-value" style={{
            fontSize: '1.75rem',
            fontWeight: 700,
            color: 'var(--text-primary)',
            fontFamily: 'var(--font-mono)',
            lineHeight: 1.2,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}>
            {value}
          </div>
          {(trend !== undefined || trendLabel) && (
            <div className="stat-trend d-flex align-items-center mt-2" style={{ fontSize: '0.75rem' }}>
              <span style={{
                color: trendColor,
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '2px',
              }}>
                {trendIcon} {trend !== undefined ? Math.abs(trend).toFixed(1) + '%' : ''}
              </span>
              {trendLabel && (
                <span className="ms-2" style={{ color: 'var(--text-muted)' }}>
                  {trendLabel}
                </span>
              )}
            </div>
          )}
          {children && (
            <div className="stat-children mt-3">
              {children}
            </div>
          )}
        </div>
      </Card.Body>
    </Card>
  );
};

StatCard.propTypes = {
  title: PropTypes.string.isRequired,
  value: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
  trend: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  trendLabel: PropTypes.string,
  icon: PropTypes.oneOfType([PropTypes.node, PropTypes.elementType]),
  iconColor: PropTypes.string,
  variant: PropTypes.oneOf([
    'default', 'primary', 'warning', 'danger', 'success', 'info',
    'risk-low', 'risk-medium', 'risk-warning', 'risk-high', 'risk-critical',
  ]),
  loading: PropTypes.bool,
  onClick: PropTypes.func,
  children: PropTypes.node,
  className: PropTypes.string,
  'aria-label': PropTypes.string,
};

export default StatCard;