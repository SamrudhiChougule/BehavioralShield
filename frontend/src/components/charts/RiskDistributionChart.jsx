import React, { useMemo } from 'react';
import ChartContainer, { CHART_COLORS, getDefaultOptions } from './ChartContainer';
import PropTypes from 'prop-types';
import Chart from 'chart.js/auto';

/**
 * Risk Distribution Chart - Doughnut chart showing risk level distribution
 * Can also show as horizontal bar chart for better accessibility
 */
const RiskDistributionChart = ({
  data = {},
  title = 'Risk Distribution',
  height = '300px',
  variant = 'doughnut', // 'doughnut' | 'bar' | 'polar'
  showLegend = true,
  showPercentages = true,
  loading = false,
  error = null,
  onSegmentClick,
  'aria-label': ariaLabel = 'Risk level distribution showing count and percentage of users at each risk level'
}) => {
  const chartData = useMemo(() => {
    // Expected data format: { LOW: count, MEDIUM: count, HIGH: count, CRITICAL: count }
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

    const labels = riskLevels.map(level => `${level} Risk`);
    const values = riskLevels.map(level => data[level] || 0);

    const backgroundColor = variant === 'bar'
      ? riskLevels.map(level => colors[level])
      : riskLevels.map(level => mutedColors[level]);
    const borderColor = riskLevels.map(level => colors[level]);

    return {
      labels,
      datasets: [{
        label: 'Users',
        data: values,
        backgroundColor,
        borderColor,
        borderWidth: variant === 'doughnut' ? 2 : 1,
        borderRadius: variant === 'bar' ? 6 : 0,
        hoverOffset: variant === 'doughnut' ? 8 : 0,
        hoverBorderWidth: variant === 'doughnut' ? 3 : 2,
      }],
    };
  }, [data, variant]);

  const options = useMemo(() => {
    const baseOptions = getDefaultOptions({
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
          display: showLegend,
          position: variant === 'bar' ? 'bottom' : 'right',
          align: 'center',
          labels: {
            ...getDefaultOptions().plugins.legend.labels,
            generateLabels: function(chart) {
              const original = Chart.overrides.doughnut.plugins.legend.labels.generateLabels(chart);
              if (!showPercentages || !chart.data.datasets[0]) return original;

              const total = chart.data.datasets[0].data.reduce((a, b) => a + b, 0);
              return original.map((item) => {
                const val = chart.data.datasets[0].data[item.index] ?? 0;
                return {
                  ...item,
                  text: total > 0
                    ? `${item.text} (${((val / total) * 100).toFixed(1)}%)`
                    : item.text,
                };
              });
            },
          },
        },
        tooltip: {
          ...getDefaultOptions().plugins.tooltip,
          callbacks: {
            label: function(context) {
              const label = context.label || '';
              const value = context.parsed;
              const total = context.chart.data.datasets[0].data.reduce((a, b) => a + b, 0);
              const percentage = total > 0 ? ((value / total) * 100).toFixed(1) : 0;
              return `${label}: ${value} users (${percentage}%)`;
            },
          },
        },
      },
      cutout: variant === 'doughnut' ? '60%' : 0,
      onClick: onSegmentClick ? (event, elements) => {
        if (elements.length > 0) {
          const element = elements[0];
          const index = element.index;
          const label = chartData.labels[index];
          const value = chartData.datasets[0].data[index];
          onSegmentClick({ riskLevel: label.replace(' Risk', ''), count: value });
        }
      } : undefined,
    });

    if (variant === 'bar') {
      return {
        ...baseOptions,
        indexAxis: 'y',
        scales: {
          x: {
            ...getDefaultOptions().scales.x,
            grid: {
              ...getDefaultOptions().scales.x.grid,
              drawOnChartArea: true,
            },
            title: {
              display: true,
              text: 'Number of Users',
              color: CHART_COLORS.text,
              font: { size: 11, weight: 500 },
            },
            beginAtZero: true,
          },
          y: {
            ...getDefaultOptions().scales.y,
            grid: {
              display: false,
              drawBorder: false,
            },
            ticks: {
              ...getDefaultOptions().scales.y.ticks,
              font: { size: 12, weight: 600 },
            },
          },
        },
      };
    }

    const { scales: _ignoredScales, ...doughnutOptions } = baseOptions;
    return doughnutOptions;
  }, [chartData, variant, showLegend, showPercentages, onSegmentClick, title]);

  if (loading) {
    return (
      <ChartContainer
        type="doughnut"
        data={{ labels: [], datasets: [] }}
        height={height}
        fallback={
          <div className="d-flex align-items-center justify-content-center h-100" style={{ minHeight: height }}>
            <div className="text-center">
              <div className="spinner-border text-primary mb-3" role="status" style={{ width: '2rem', height: '2rem' }}>
                <span className="visually-hidden">Loading chart...</span>
              </div>
              <p className="text-secondary mb-0">Loading risk distribution...</p>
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
        type="doughnut"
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

  const total = Object.values(data).reduce((sum, v) => sum + (v || 0), 0);
  if (total === 0) {
    return (
      <ChartContainer
        type="doughnut"
        data={{ labels: [], datasets: [] }}
        height={height}
        fallback={
          <div className="d-flex align-items-center justify-content-center h-100" style={{ minHeight: height }}>
            <div className="text-center p-4">
              <svg className="mb-3" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ color: CHART_COLORS.text }}>
                <circle cx="12" cy="12" r="10"></circle>
                <path d="M12 8v4M12 16h.01"></path>
              </svg>
              <p className="text-secondary mb-0">No risk data available</p>
            </div>
          </div>
        }
        aria-label={`${ariaLabel} - No data available`}
      />
    );
  }

  return (
    <ChartContainer
      type={variant === 'polar' ? 'polarArea' : variant}
      data={chartData}
      options={options}
      height={height}
      aria-label={ariaLabel}
    />
  );
};

RiskDistributionChart.propTypes = {
  data: PropTypes.shape({
    LOW: PropTypes.number,
    MEDIUM: PropTypes.number,
    HIGH: PropTypes.number,
    CRITICAL: PropTypes.number,
  }),
  title: PropTypes.string,
  height: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  variant: PropTypes.oneOf(['doughnut', 'bar', 'polar']),
  showLegend: PropTypes.bool,
  showPercentages: PropTypes.bool,
  loading: PropTypes.bool,
  error: PropTypes.string,
  onSegmentClick: PropTypes.func,
  'aria-label': PropTypes.string,
};


export default RiskDistributionChart;