import React, { useMemo } from 'react';
import ChartContainer, { CHART_COLORS, getDefaultOptions, createGradient } from './ChartContainer';
import PropTypes from 'prop-types';

/**
 * Anomaly Trend Chart - Shows anomaly count over time
 * Supports multiple series: total anomalies, by risk level
 */
const AnomalyTrendChart = ({
  data = [],
  title = 'Anomaly Trend',
  height = '350px',
  showRiskBreakdown = true,
  timeRange = '30d',
  onDataPointClick,
  loading = false,
  error = null,
  'aria-label': ariaLabel = 'Anomaly trend over time showing daily anomaly counts by risk level'
}) => {
  // Process data into chart format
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

    if (showRiskBreakdown) {
      // Stacked area chart by risk level
      const riskLevels = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
      const colors = {
        LOW: CHART_COLORS.low,
        MEDIUM: CHART_COLORS.medium,
        HIGH: CHART_COLORS.high,
        CRITICAL: CHART_COLORS.critical,
      };
      const mutedColors = {
        LOW: CHART_COLORS.lowMuted,
        MEDIUM: CHART_COLORS.mediumMuted,
        HIGH: CHART_COLORS.highMuted,
        CRITICAL: CHART_COLORS.criticalMuted,
      };

      riskLevels.forEach((level, index) => {
        datasets.push({
          label: level,
          data: sortedData.map(d => d[`${level.toLowerCase()}_count`] || 0),
          backgroundColor: (ctx) => createGradient(ctx.chart.ctx, [
            { offset: 0, color: mutedColors[level] },
            { offset: 1, color: 'rgba(0,0,0,0)' },
          ]),
          borderColor: colors[level],
          borderWidth: 1.5,
          fill: true,
          tension: 0.3,
          pointRadius: 0,
          pointHoverRadius: 5,
          pointBackgroundColor: colors[level],
          pointBorderColor: '#ffffff',
          pointBorderWidth: 2,
          order: index,
          stack: 'anomalies',
        });
      });
    } else {
      // Single line chart for total anomalies
      datasets.push({
        label: 'Total Anomalies',
        data: sortedData.map(d => d.total_anomalies || d.count || 0),
        backgroundColor: (ctx) => createGradient(ctx.chart.ctx, [
          { offset: 0, color: CHART_COLORS.primaryMuted },
          { offset: 1, color: 'rgba(0,0,0,0)' },
        ]),
        borderColor: CHART_COLORS.primary,
        borderWidth: 2,
        fill: true,
        tension: 0.3,
        pointRadius: 3,
        pointHoverRadius: 6,
        pointBackgroundColor: CHART_COLORS.primary,
        pointBorderColor: '#ffffff',
        pointBorderWidth: 2,
      });
    }

    return { labels, datasets };
  }, [data, showRiskBreakdown]);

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
      legend: {
        ...getDefaultOptions().plugins.legend,
        display: showRiskBreakdown,
      },
      tooltip: {
        ...getDefaultOptions().plugins.tooltip,
        callbacks: {
          label: function(context) {
            const label = context.dataset.label || '';
            const value = context.parsed.y;
            return `${label}: ${value}`;
          },
          footer: function(tooltipItems) {
            if (tooltipItems.length > 0) {
              const total = tooltipItems.reduce((sum, item) => sum + item.parsed.y, 0);
              return `Total: ${total}`;
            }
            return '';
          },
        },
      },
    },
    scales: {
      ...getDefaultOptions().scales,
      x: {
        ...getDefaultOptions().scales.x,
        title: {
          display: true,
          text: 'Date',
          color: CHART_COLORS.text,
          font: { size: 11, weight: 500 },
        },
      },
      y: {
        ...getDefaultOptions().scales.y,
        title: {
          display: true,
          text: 'Anomaly Count',
          color: CHART_COLORS.text,
          font: { size: 11, weight: 500 },
        },
        stacked: showRiskBreakdown,
        beginAtZero: true,
      },
    },
    onClick: onDataPointClick ? (event, elements) => {
      if (elements.length > 0) {
        const element = elements[0];
        const datasetIndex = element.datasetIndex;
        const index = element.index;
        const label = chartData.labels[index];
        const datasetLabel = chartData.datasets[datasetIndex].label;
        const value = chartData.datasets[datasetIndex].data[index];
        onDataPointClick({ date: label, riskLevel: datasetLabel, count: value });
      }
    } : undefined,
  }), [chartData, showRiskBreakdown, onDataPointClick, title]);

  // Loading state
  if (loading) {
    return (
      <ChartContainer
        type="line"
        data={{ labels: [], datasets: [] }}
        height={height}
        fallback={
          <div className="d-flex align-items-center justify-content-center h-100" style={{ minHeight: height }}>
            <div className="text-center">
              <div className="spinner-border text-primary mb-3" role="status" style={{ width: '2rem', height: '2rem' }}>
                <span className="visually-hidden">Loading chart...</span>
              </div>
              <p className="text-secondary mb-0">Loading anomaly trend...</p>
            </div>
          </div>
        }
        aria-label={ariaLabel}
      />
    );
  }

  // Error state
  if (error) {
    return (
      <ChartContainer
        type="line"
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

  // Empty state
  if (!data || data.length === 0) {
    return (
      <ChartContainer
        type="line"
        data={{ labels: [], datasets: [] }}
        height={height}
        fallback={
          <div className="d-flex align-items-center justify-content-center h-100" style={{ minHeight: height }}>
            <div className="text-center p-4">
              <svg className="mb-3" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ color: CHART_COLORS.text }}>
                <path d="M3 3v18h18"></path>
                <path d="M19 9V5a2 2 0 0 0-2-2h-9a2 2 0 0 0-2 2v4"></path>
              </svg>
              <p className="text-secondary mb-0">No anomaly data available for this period</p>
            </div>
          </div>
        }
        aria-label={`${ariaLabel} - No data available`}
      />
    );
  }

  return (
    <ChartContainer
      type="line"
      data={chartData}
      options={options}
      height={height}
      aria-label={ariaLabel}
    />
  );
};

AnomalyTrendChart.propTypes = {
  data: PropTypes.arrayOf(PropTypes.shape({
    date: PropTypes.oneOfType([PropTypes.string, PropTypes.instanceOf(Date)]).isRequired,
    total_anomalies: PropTypes.number,
    count: PropTypes.number,
    low_count: PropTypes.number,
    medium_count: PropTypes.number,
    high_count: PropTypes.number,
    critical_count: PropTypes.number,
  })),
  title: PropTypes.string,
  height: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  showRiskBreakdown: PropTypes.bool,
  timeRange: PropTypes.string,
  onDataPointClick: PropTypes.func,
  loading: PropTypes.bool,
  error: PropTypes.string,
  'aria-label': PropTypes.string,
};


export default AnomalyTrendChart;