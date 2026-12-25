import React, { useRef, useEffect, useMemo } from 'react';
import { Chart, registerables } from 'chart.js';
import PropTypes from 'prop-types';

// Register all Chart.js components
Chart.register(...registerables);

/**
 * Professional Light Theme Chart Colors
 */
export const CHART_COLORS = {
  // Primary colors
  primary: '#2563eb',
  primaryHover: '#1d4ed8',
  primaryMuted: 'rgba(37, 99, 235, 0.15)',

  // Risk colors
  low: '#16a34a',
  lowMuted: 'rgba(22, 163, 74, 0.15)',
  medium: '#d97706',
  mediumMuted: 'rgba(217, 119, 6, 0.15)',
  high: '#ea580c',
  highMuted: 'rgba(234, 88, 12, 0.15)',
  critical: '#dc2626',
  criticalMuted: 'rgba(220, 38, 38, 0.15)',

  // Accent colors
  cyan: '#0891b2',
  cyanMuted: 'rgba(8, 145, 178, 0.15)',
  purple: '#7c3aed',
  purpleMuted: 'rgba(124, 58, 237, 0.15)',

  // UI colors (Light Theme)
  grid: '#e2e8f0',
  text: '#64748b',
  textSecondary: '#475569',
  textPrimary: '#0f172a',
  background: '#ffffff',
  surface: '#ffffff',
  border: '#cbd5e1',
};

/**
 * Default chart options for light theme
 */
export const getDefaultOptions = (overrides = {}) => ({
  responsive: true,
  maintainAspectRatio: false,
  animation: {
    duration: 750,
    easing: 'easeOutQuart',
  },
  interaction: {
    mode: 'index',
    intersect: false,
  },
  plugins: {
    legend: {
      display: true,
      position: 'top',
      align: 'end',
      labels: {
        color: '#334155',
        font: {
          family: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
          size: 11,
          weight: 500,
        },
        padding: 16,
        usePointStyle: true,
        pointStyle: 'circle',
      },
    },
    tooltip: {
      backgroundColor: '#ffffff',
      titleColor: '#0f172a',
      bodyColor: '#334155',
      borderColor: '#cbd5e1',
      borderWidth: 1,
      padding: 12,
      cornerRadius: 8,
      displayColors: true,
      usePointStyle: true,
      titleFont: {
        size: 13,
        weight: 600,
      },
      bodyFont: {
        size: 12,
      },
      footerFont: {
        size: 11,
      },
    },
  },
  scales: {
    x: {
      grid: {
        color: CHART_COLORS.grid,
        drawBorder: false,
        drawOnChartArea: true,
      },
      ticks: {
        color: CHART_COLORS.text,
        font: {
          size: 10,
          family: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        },
        padding: 8,
        maxRotation: 0,
        autoSkip: true,
        maxTicksLimit: 12,
      },
      border: {
        display: false,
      },
    },
    y: {
      grid: {
        color: CHART_COLORS.grid,
        drawBorder: false,
        drawOnChartArea: true,
      },
      ticks: {
        color: CHART_COLORS.text,
        font: {
          size: 10,
          family: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        },
        padding: 8,
        callback: function(value) {
          if (value >= 1000000) return (value / 1000000).toFixed(1) + 'M';
          if (value >= 1000) return (value / 1000).toFixed(1) + 'K';
          return value;
        },
      },
      border: {
        display: false,
      },
    },
  },
  ...overrides,
});

/**
 * Chart Container Wrapper Component
 * Handles canvas ref, resize, and cleanup
 */
const ChartContainer = React.memo(({
  type,
  data,
  options = {},
  width,
  height,
  className = '',
  onChartReady,
  fallback,
  'aria-label': ariaLabel = 'Chart',
  role = 'img'
}) => {
  const canvasRef = useRef(null);
  const chartRef = useRef(null);
  const isMounted = useRef(true);

  const mergedOptions = useMemo(() => {
    const opts = getDefaultOptions(options);
    if (['doughnut', 'pie', 'polarArea'].includes(type)) {
      const { scales: _ignored, ...nonCartesian } = opts;
      return nonCartesian;
    }
    return opts;
  }, [options, type]);

  useEffect(() => {
    isMounted.current = true;

    if (!canvasRef.current) return;

    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;

    // Destroy existing chart instance
    if (chartRef.current) {
      chartRef.current.destroy();
    }

    chartRef.current = new Chart(ctx, {
      type,
      data,
      options: mergedOptions,
    });

    if (onChartReady) {
      onChartReady(chartRef.current);
    }

    return () => {
      isMounted.current = false;
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, [type, data, mergedOptions, onChartReady]);

  // Handle resize
  useEffect(() => {
    const handleResize = () => {
      if (chartRef.current) {
        chartRef.current.resize();
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  if (fallback && (!data || (Array.isArray(data.datasets) && data.datasets.length === 0))) {
    return (
      <div
        className={`chart-fallback ${className}`}
        style={{ width, height, minHeight: height || '300px' }}
        role={role}
        aria-label={ariaLabel}
      >
        {fallback}
      </div>
    );
  }

  return (
    <div
      className={`chart-container ${className}`}
      style={{ width: width || '100%', height: height || '300px', position: 'relative' }}
      role={role}
      aria-label={ariaLabel}
    >
      <canvas ref={canvasRef} />
    </div>
  );
});

ChartContainer.propTypes = {
  type: PropTypes.oneOf(['line', 'bar', 'doughnut', 'pie', 'radar', 'polarArea', 'scatter', 'bubble']).isRequired,
  data: PropTypes.shape({
    labels: PropTypes.arrayOf(PropTypes.oneOfType([PropTypes.string, PropTypes.number])),
    datasets: PropTypes.arrayOf(PropTypes.object),
  }).isRequired,
  options: PropTypes.object,
  width: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  height: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  className: PropTypes.string,
  onChartReady: PropTypes.func,
  fallback: PropTypes.node,
  'aria-label': PropTypes.string,
  role: PropTypes.string,
};


/**
 * Helper function to create gradient fills
 */
export const createGradient = (ctx, colorStops) => {
  if (!ctx) return colorStops[0].color;
  const gradient = ctx.createLinearGradient(0, 0, 0, 400);
  colorStops.forEach(({ offset, color }) => {
    gradient.addColorStop(offset, color);
  });
  return gradient;
};

/**
 * Helper to format numbers for tooltips
 */
export const formatNumber = (num) => {
  if (num >= 1000000) return (num / 1000000).toFixed(2) + 'M';
  if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
  return num.toLocaleString();
};

/**
 * Helper to format percentage
 */
export const formatPercent = (num) => `${num.toFixed(1)}%`;

export default ChartContainer;