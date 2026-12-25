import React, { useMemo } from 'react';
import ChartContainer, { CHART_COLORS, getDefaultOptions } from './ChartContainer';
import PropTypes from 'prop-types';

/**
 * User Activity Chart - Shows authentication volume and risk score over time for a specific user
 * Dual-axis chart: bars for auth count, line for risk score
 */
const UserActivityChart = ({
  data = [],
  title = 'User Activity',
  height = '350px',
  showAuthVolume = true,
  showRiskScore = true,
  showAnomalies = true,
  loading = false,
  error = null,
  onDataPointClick,
  'aria-label': ariaLabel = 'User activity chart showing daily authentication volume and risk score over time'
}) => {
  const chartData = useMemo(() => {
    if (!data || data.length === 0) {
      return { labels: [], datasets: [] };
    }

    // Sort by date
    const sortedData = [...data].sort((a, b) => new Date(a.date) - new Date(b.date));

    const labels = sortedData.map(d => {
      const date = new Date(d.date);
      return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    });

    const datasets = [];

    if (showAuthVolume) {
      datasets.push({
        type: 'bar',
        label: 'Authentications',
        data: sortedData.map(d => d.auth_count || d.authentications || 0),
        backgroundColor: (ctx) => {
          const isAnomaly = sortedData[ctx.dataIndex]?.anomaly_detected;
          if (isAnomaly) return CHART_COLORS.highMuted.replace('0.15', '0.3');
          return CHART_COLORS.primaryMuted;
        },
        borderColor: (ctx) => {
          const isAnomaly = sortedData[ctx.dataIndex]?.anomaly_detected;
          return isAnomaly ? CHART_COLORS.high : CHART_COLORS.primary;
        },
        borderWidth: (ctx) => sortedData[ctx.dataIndex]?.anomaly_detected ? 2 : 1,
        borderRadius: 4,
        yAxisID: 'y',
        order: 2,
      });
    }

    if (showRiskScore) {
      datasets.push({
        type: 'line',
        label: 'Risk Score',
        data: sortedData.map(d => d.risk_score || 0),
        backgroundColor: CHART_COLORS.cyanMuted,
        borderColor: CHART_COLORS.cyan,
        borderWidth: 2,
        fill: true,
        tension: 0.3,
        pointRadius: 4,
        pointHoverRadius: 7,
        pointBackgroundColor: (ctx) => {
          const isAnomaly = sortedData[ctx.dataIndex]?.anomaly_detected;
          return isAnomaly ? CHART_COLORS.high : CHART_COLORS.cyan;
        },
        pointBorderColor: '#ffffff',
        pointBorderWidth: 2,
        yAxisID: 'y1',
        order: 1,
      });
    }

    if (showAnomalies) {
      // Add anomaly markers as a scatter dataset
      const anomalyData = sortedData
        .map((d, i) => d.anomaly_detected ? { x: i, y: d.risk_score || 0 } : null)
        .filter(Boolean);

      if (anomalyData.length > 0) {
        datasets.push({
          type: 'scatter',
          label: 'Anomalies',
          data: anomalyData,
          backgroundColor: CHART_COLORS.high,
          borderColor: CHART_COLORS.high,
          borderWidth: 2,
          pointRadius: 8,
          pointStyle: 'triangle',
          pointRotation: 0,
          showLine: false,
          yAxisID: 'y1',
          order: 0,
        });
      }
    }

    return { labels, datasets };
  }, [data, showAuthVolume, showRiskScore, showAnomalies]);

  const options = useMemo(() => getDefaultOptions({
    plugins: {
      ...getDefaultOptions().plugins,
      title: {
        display: !!title,
        text: title,
        color: CHART_COLORS.textPrimary,
        font: { size: 14, weight: 600 },
        padding: { bottom: 16 },
      },
      tooltip: {
        ...getDefaultOptions().plugins.tooltip,
        callbacks: {
          label: function(context) {
            const label = context.dataset.label || '';
            const value = context.parsed.y;
            if (context.dataset.type === 'bar') {
              return `${label}: ${value}`;
            }
            return `${label}: ${value.toFixed(1)}`;
          },
          afterLabel: function(context) {
            const dataPoint = data[context.dataIndex];
            if (dataPoint?.anomaly_detected) {
              return '⚠ Anomaly Detected';
            }
            return '';
          },
        },
      },
    },
    scales: {
      x: {
        ...getDefaultOptions().scales.x,
        grid: {
          ...getDefaultOptions().scales.x.grid,
          drawOnChartArea: false,
        },
        title: {
          display: true,
          text: 'Date',
          color: CHART_COLORS.text,
          font: { size: 11, weight: 500 },
        },
      },
      y: {
        ...getDefaultOptions().scales.y,
        type: 'linear',
        display: showAuthVolume,
        position: 'left',
        title: {
          display: true,
          text: 'Authentications',
          color: CHART_COLORS.text,
          font: { size: 11, weight: 500 },
        },
        beginAtZero: true,
        grid: {
          ...getDefaultOptions().scales.y.grid,
          drawOnChartArea: false,
        },
      },
      y1: {
        ...getDefaultOptions().scales.y,
        type: 'linear',
        display: showRiskScore,
        position: 'right',
        title: {
          display: true,
          text: 'Risk Score',
          color: CHART_COLORS.text,
          font: { size: 11, weight: 500 },
        },
        min: 0,
        max: 100,
        grid: {
          drawOnChartArea: false,
          drawBorder: false,
        },
      },
    },
    onClick: onDataPointClick ? (event, elements) => {
      if (elements.length > 0) {
        const element = elements[0];
        const index = element.index;
        const label = chartData.labels[index];
        const authValue = showAuthVolume ? chartData.datasets.find(d => d.type === 'bar')?.data[index] : null;
        const riskValue = showRiskScore ? chartData.datasets.find(d => d.type === 'line')?.data[index] : null;
        const isAnomaly = data[index]?.anomaly_detected;
        onDataPointClick({
          date: label,
          authCount: authValue,
          riskScore: riskValue,
          isAnomaly
        });
      }
    } : undefined,
  }), [chartData, data, showAuthVolume, showRiskScore, onDataPointClick, title]);

  if (loading) {
    return (
      <ChartContainer
        type="bar"
        data={{ labels: [], datasets: [] }}
        height={height}
        fallback={
          <div className="d-flex align-items-center justify-content-center h-100" style={{ minHeight: height }}>
            <div className="text-center">
              <div className="spinner-border text-primary mb-3" role="status" style={{ width: '2rem', height: '2rem' }}>
                <span className="visually-hidden">Loading chart...</span>
              </div>
              <p className="text-secondary mb-0">Loading user activity...</p>
            </div>
          </div>
        }
        aria-label={ariaLabel}
      />
    );
  }

  if (error) {
    return (
      <ChartContainer
        type="bar"
        data={{ labels: [], datasets: [] }}
        height={height}
        fallback={
          <div className="d-flex align-items-center justify-content-center h-100" style={{ minHeight: height }}>
            <div className="text-center p-4">
              <svg className="mb-3" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ color: CHART_COLORS.high }}>
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="12" y1="8" x2="12" y2="12"></line>
                <line x1="12" y1="16" x2="12.01" y2="16"></line>
              </svg>
              <p className="text-danger mb-1">Failed to load chart</p>
              <p className="text-secondary small">{error}</p>
            </div>
          </div>
        }
        aria-label={`${ariaLabel} - Error loading data`}
      />
    );
  }

  if (!data || data.length === 0) {
    return (
      <ChartContainer
        type="bar"
        data={{ labels: [], datasets: [] }}
        height={height}
        fallback={
          <div className="d-flex align-items-center justify-content-center h-100" style={{ minHeight: height }}>
            <div className="text-center p-4">
              <svg className="mb-3" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ color: CHART_COLORS.text }}>
                <path d="M3 3v18h18"></path>
                <path d="M19 9V5a2 2 0 0 0-2-2h-9a2 2 0 0 0-2 2v4"></path>
              </svg>
              <p className="text-secondary mb-0">No activity data for this user</p>
            </div>
          </div>
        }
        aria-label={`${ariaLabel} - No data available`}
      />
    );
  }

  return (
    <ChartContainer
      type="bar"
      data={chartData}
      options={options}
      height={height}
      aria-label={ariaLabel}
    />
  );
};

UserActivityChart.propTypes = {
  data: PropTypes.arrayOf(PropTypes.shape({
    date: PropTypes.oneOfType([PropTypes.string, PropTypes.instanceOf(Date)]).isRequired,
    auth_count: PropTypes.number,
    authentications: PropTypes.number,
    risk_score: PropTypes.number,
    anomaly_detected: PropTypes.bool,
  })),
  title: PropTypes.string,
  height: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  showAuthVolume: PropTypes.bool,
  showRiskScore: PropTypes.bool,
  showAnomalies: PropTypes.bool,
  loading: PropTypes.bool,
  error: PropTypes.string,
  onDataPointClick: PropTypes.func,
  'aria-label': PropTypes.string,
};


export default UserActivityChart;