import React, { useMemo, useRef, useEffect, useState, useCallback } from 'react';
import PropTypes from 'prop-types';
import { CHART_COLORS } from './ChartContainer';

/**
 * User Activity Heatmap - Adaptive Calendar-style heatmap showing daily activity intensity.
 * Dynamically scales cell width and height to utilize all available card space.
 * Renders complete continuous calendar weeks so no empty voids occur.
 */
const UserActivityHeatmap = ({
  data = [],
  title = 'Activity Heatmap',
  height = '350px',
  metric = 'auth_count', // 'auth_count' | 'risk_score' | 'anomaly'
  colorScheme = 'blue', // 'blue' | 'green' | 'red' | 'purple'
  showTooltip = true,
  loading = false,
  error = null,
  onCellClick,
  'aria-label': ariaLabel = 'Calendar heatmap showing daily user activity intensity'
}) => {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const tooltipRef = useRef(null);
  const [hoveredCell, setHoveredCell] = useState(null);
  // resizeTick is a counter that increments on resize to trigger the draw useEffect.
  // Actual width is read directly from the DOM at draw-time (not stored in state).
  const [resizeTick, setResizeTick] = useState(0);

  const layoutRef = useRef({
    cellWidth: 40,
    cellHeight: 32,
    cellGap: 4,
    labelWidth: 38,
    headerHeight: 28,
    offsetX: 0,
    startSunday: new Date(),
    allCells: [],
  });

  // ResizeObserver: attach whenever containerRef is mounted (after loading/empty states)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let lastW = 0;
    const onResize = () => {
      const w = el.clientWidth || 0;
      if (w > 0 && w !== lastW) {
        lastW = w;
        setResizeTick(t => t + 1);
      }
    };
    onResize();
    const observer = new ResizeObserver(onResize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [data.length, loading, error]);

  // Color schemes for different metrics (Light Theme)
  const colorSchemes = useMemo(() => ({
    blue: [
      { threshold: 0.0, color: '#f8fafc', text: '#64748b' },
      { threshold: 0.05, color: '#e0f2fe', text: '#0369a1' },
      { threshold: 0.2, color: '#bae6fd', text: '#0284c7' },
      { threshold: 0.4, color: '#60a5fa', text: '#ffffff' },
      { threshold: 0.6, color: '#3b82f6', text: '#ffffff' },
      { threshold: 0.8, color: '#2563eb', text: '#ffffff' },
      { threshold: 1.0, color: '#1d4ed8', text: '#ffffff' },
    ],
    red: [
      { threshold: 0.0, color: '#f8fafc', text: '#64748b' },
      { threshold: 0.05, color: '#fee2e2', text: '#b91c1c' },
      { threshold: 0.2, color: '#fca5a5', text: '#991b1b' },
      { threshold: 0.4, color: '#f87171', text: '#ffffff' },
      { threshold: 0.6, color: '#ef4444', text: '#ffffff' },
      { threshold: 0.8, color: '#dc2626', text: '#ffffff' },
      { threshold: 1.0, color: '#b91c1c', text: '#ffffff' },
    ],
    purple: [
      { threshold: 0.0, color: '#f8fafc', text: '#64748b' },
      { threshold: 0.05, color: '#f3e8ff', text: '#7e22ce' },
      { threshold: 0.2, color: '#e9d5ff', text: '#6b21a8' },
      { threshold: 0.4, color: '#c084fc', text: '#ffffff' },
      { threshold: 0.6, color: '#a855f7', text: '#ffffff' },
      { threshold: 0.8, color: '#9333ea', text: '#ffffff' },
      { threshold: 1.0, color: '#6d28d9', text: '#ffffff' },
    ],
    green: [
      { threshold: 0.0, color: '#f8fafc', text: '#64748b' },
      { threshold: 0.05, color: '#dcfce7', text: '#15803d' },
      { threshold: 0.2, color: '#bbf7d0', text: '#166534' },
      { threshold: 0.4, color: '#4ade80', text: '#ffffff' },
      { threshold: 0.6, color: '#22c55e', text: '#ffffff' },
      { threshold: 0.8, color: '#16a34a', text: '#ffffff' },
      { threshold: 1.0, color: '#15803d', text: '#ffffff' },
    ],
  }), []);

  // Process data into continuous calendar grid spanning full observed window
  const heatmapData = useMemo(() => {
    if (!data || data.length === 0) {
      return {
        allCells: [],
        weeks: 0,
        maxValue: 0,
        activeDaysCount: 0,
        totalDays: 0,
        totalMetricSum: 0,
        peakDay: null,
        dateRange: null,
        startSunday: new Date(),
        endSaturday: new Date(),
      };
    }

    const validData = Array.isArray(data) ? data.filter(d => d && d.date) : [];
    if (validData.length === 0) {
      return {
        allCells: [],
        weeks: 0,
        maxValue: 0,
        activeDaysCount: 0,
        totalDays: 0,
        totalMetricSum: 0,
        peakDay: null,
        dateRange: null,
        startSunday: new Date(),
        endSaturday: new Date(),
      };
    }

    // Map by date key (YYYY-MM-DD)
    const dataMap = new Map();
    let maxValue = 1;
    const timestamps = [];

    validData.forEach(d => {
      const dObj = new Date(d.date);
      if (isNaN(dObj.getTime())) return;
      const key = dObj.toISOString().split('T')[0];
      dataMap.set(key, d);

      const val = Number(d[metric]) || 0;
      if (val > maxValue) maxValue = val;
      timestamps.push(dObj.getTime());
    });

    if (timestamps.length === 0) {
      return {
        allCells: [],
        weeks: 0,
        maxValue: 0,
        activeDaysCount: 0,
        totalDays: 0,
        totalMetricSum: 0,
        peakDay: null,
        dateRange: null,
        startSunday: new Date(),
        endSaturday: new Date(),
      };
    }

    let endDate = new Date(Math.max(...timestamps));
    let startDate = new Date(Math.min(...timestamps));

    // Ensure a minimum span of at least 4 weeks (28 days) so small sets look like a real calendar
    const currentSpanDays = Math.round((endDate.getTime() - startDate.getTime()) / (24 * 3600 * 1000));
    if (currentSpanDays < 27) {
      startDate = new Date(endDate.getTime() - 27 * 24 * 3600 * 1000);
    }

    // Align to Sunday-to-Saturday bounds
    const startSunday = new Date(startDate);
    startSunday.setHours(0, 0, 0, 0);
    startSunday.setDate(startSunday.getDate() - startSunday.getDay());

    const endSaturday = new Date(endDate);
    endSaturday.setHours(23, 59, 59, 999);
    endSaturday.setDate(endSaturday.getDate() + (6 - endSaturday.getDay()));

    const totalDays = Math.max(7, Math.round((endSaturday - startSunday) / (24 * 3600 * 1000)) + 1);
    const weeks = Math.max(1, Math.ceil(totalDays / 7));

    // Generate EVERY day cell in the calendar range
    const allCells = [];
    const cur = new Date(startSunday);
    let activeDaysCount = 0;
    let totalMetricSum = 0;
    let peakDay = null;

    while (cur <= endSaturday) {
      const key = cur.toISOString().split('T')[0];
      const raw = dataMap.get(key) || { date: key, [metric]: 0, auth_count: 0, risk_score: 0, anomaly: 0 };
      const val = Number(raw[metric]) || 0;
      const normalized = maxValue > 0 && val > 0 ? Math.min(1, Math.max(0.06, val / maxValue)) : 0;
      const hasActivity = dataMap.has(key) && val > 0;
      const isAnomaly = Boolean(raw.anomaly_detected || raw.is_anomaly || (metric === 'anomaly' && val > 0));

      if (hasActivity) {
        activeDaysCount++;
        totalMetricSum += val;
        if (!peakDay || val > (peakDay.value || 0)) {
          peakDay = { date: key, value: val };
        }
      }

      allCells.push({
        date: new Date(cur),
        dateStr: key,
        value: val,
        normalized,
        hasActivity,
        isAnomaly,
        raw,
      });

      cur.setDate(cur.getDate() + 1);
    }

    return {
      allCells,
      weeks,
      maxValue,
      activeDaysCount,
      totalDays,
      totalMetricSum,
      peakDay,
      dateRange: { start: startDate, end: endDate },
      startSunday,
      endSaturday,
    };
  }, [data, metric]);

  // Color lookup helper
  const getColorInfoForValue = useCallback((normalized, hasActivity) => {
    if (!hasActivity || normalized === 0) {
      return { color: '#f8fafc', text: '#94a3b8', border: '#e2e8f0' };
    }
    const scheme = colorSchemes[colorScheme] || colorSchemes.blue;
    for (let i = scheme.length - 1; i >= 0; i--) {
      if (normalized >= scheme[i].threshold) {
        return {
          color: scheme[i].color,
          text: scheme[i].text || (i >= 3 ? '#ffffff' : '#0f172a'),
          border: 'rgba(0,0,0,0.08)',
        };
      }
    }
    return { color: scheme[0].color, text: scheme[0].text, border: '#e2e8f0' };
  }, [colorScheme, colorSchemes]);

  // Render heatmap on canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { allCells, weeks, startSunday, dateRange } = heatmapData;
    if (allCells.length === 0 || !dateRange) return;

    // Read width directly from the DOM at draw-time (synchronous, always current).
    // Falls back through canvas parent → 900px default.
    const domW = containerRef.current?.clientWidth || 0;
    const containerW = domW || canvas.parentElement?.clientWidth || 900;
    const containerH = parseInt(height, 10) || 480;

    const labelWidth = 46; // Left day labels ('Sun', 'Mon', etc.)
    const rightMargin = 16; // Margin on right
    const headerHeight = 28; // Top month labels
    const legendHeight = 36; // Bottom legend
    const topPadding = 6;
    const bottomPadding = 8;

    const canvasAvailableWidth = Math.max(containerW - 24, 300);

    // Usable grid space - fills 100% of available horizontal width
    const innerW = Math.max(canvasAvailableWidth - labelWidth - rightMargin, 200);

    // Dynamic cell gap: 6px for open/few weeks, 4px for medium, 3px for dense
    const cellGap = weeks <= 8 ? 6 : weeks <= 16 ? 4 : 3;

    // Cell width scales to fill 100% of available width across all week columns without arbitrary caps
    const rawCellW = Math.floor((innerW - (weeks - 1) * cellGap) / weeks);
    const cellWidth = Math.max(22, rawCellW);

    // Cell height scales to ensure all 7 days (Sun through Sat) and legend fit perfectly without vertical clipping
    const telemetryStripH = 46;
    const containerPaddingH = 16;
    const overheadH = headerHeight + legendHeight + topPadding + bottomPadding + telemetryStripH + containerPaddingH;
    const availableGridH = Math.max(containerH - overheadH, 210);

    const rawCellH = Math.floor((availableGridH - 6 * cellGap) / 7);
    const cellHeight = Math.max(26, Math.min(rawCellH, 65));
    const borderRadius = Math.max(3, Math.min(8, Math.floor(Math.min(cellWidth, cellHeight) * 0.16)));

    const gridWidth = weeks * cellWidth + (weeks - 1) * cellGap;
    const gridHeight = 7 * cellHeight + 6 * cellGap;

    const totalWidth = Math.max(canvasAvailableWidth, labelWidth + gridWidth + rightMargin);
    const totalHeight = headerHeight + gridHeight + legendHeight + topPadding + bottomPadding;

    // Horizontal centering offset if gridWidth < innerW
    const extraW = Math.max(0, innerW - gridWidth);
    const offsetX = Math.floor(extraW / 2);

    layoutRef.current = {
      cellWidth,
      cellHeight,
      cellGap,
      labelWidth,
      headerHeight: headerHeight + topPadding,
      offsetX,
      startSunday,
      allCells,
    };

    // Set canvas dimensions with DPR scaling for sharp rendering
    const dpr = window.devicePixelRatio || 1;
    canvas.width = totalWidth * dpr;
    canvas.height = totalHeight * dpr;
    canvas.style.width = `${totalWidth}px`;
    canvas.style.height = `${totalHeight}px`;
    ctx.scale(dpr, dpr);

    // Clear background
    ctx.clearRect(0, 0, totalWidth, totalHeight);

    const actualHeaderY = headerHeight + topPadding;

    // Draw all cells
    allCells.forEach(cell => {
      const dayOfWeek = cell.date.getDay(); // 0 = Sunday, 6 = Saturday
      const weekOffset = Math.floor((cell.date.getTime() - startSunday.getTime()) / (7 * 24 * 60 * 60 * 1000));

      const x = offsetX + labelWidth + weekOffset * (cellWidth + cellGap);
      const y = actualHeaderY + dayOfWeek * (cellHeight + cellGap);

      const colorInfo = getColorInfoForValue(cell.normalized, cell.hasActivity);

      // Draw cell body
      ctx.fillStyle = colorInfo.color;
      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(x, y, cellWidth, cellHeight, borderRadius);
      } else {
        ctx.rect(x, y, cellWidth, cellHeight);
      }
      ctx.fill();

      // Border
      ctx.strokeStyle = colorInfo.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      // Anomaly indicator dot (ruby red) on anomalous days
      if (cell.isAnomaly) {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        const dotRadius = Math.max(3.5, Math.min(6, Math.floor(cellHeight * 0.12)));
        ctx.arc(x + cellWidth - dotRadius - 5, y + dotRadius + 5, dotRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // Draw day number & metric value with dynamic font scaling
      if (cellWidth >= 32 && cellHeight >= 24) {
        const dayNum = cell.date.getDate();
        const isSpacious = cellWidth >= 65 && cellHeight >= 36;
        const isMedium = cellWidth >= 48 && cellHeight >= 28;

        // Day of month number (top-left)
        ctx.fillStyle = colorInfo.text;
        const dayFontSize = isSpacious ? 12 : isMedium ? 11 : 10;
        ctx.font = `600 ${dayFontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(String(dayNum), x + (isSpacious ? 8 : 5), y + (isSpacious ? 6 : 4));

        // Value in center (only if cell has activity)
        if (cell.hasActivity && cell.value > 0) {
          const valFontSize = isSpacious ? 14 : isMedium ? 12 : 11;
          ctx.font = `bold ${valFontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          let displayVal = cell.value >= 1000 ? `${(cell.value / 1000).toFixed(1)}k` : String(cell.value);
          if (metric === 'risk_score') displayVal = Math.round(cell.value);
          ctx.fillText(displayVal, x + cellWidth / 2, y + cellHeight / 2 + (isSpacious ? 4 : 3));
        }
      }

      // Highlight hovered cell
      if (hoveredCell && hoveredCell.dateStr === cell.dateStr) {
        ctx.strokeStyle = CHART_COLORS.primary || '#2563eb';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(x, y, cellWidth, cellHeight, borderRadius);
        } else {
          ctx.rect(x, y, cellWidth, cellHeight);
        }
        ctx.stroke();
      }
    });

    // Draw day labels along left (Sun, Mon, Tue, Wed, Thu, Fri, Sat)
    ctx.fillStyle = CHART_COLORS.text || '#64748b';
    ctx.font = '500 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    dayLabels.forEach((label, i) => {
      // Show every day if cellHeight >= 22, otherwise alternate days
      if (cellHeight >= 22 || i % 2 === 0) {
        const y = actualHeaderY + i * (cellHeight + cellGap) + cellHeight / 2;
        ctx.fillText(label, offsetX + labelWidth - 8, y);
      }
    });

    // Draw month labels along top
    ctx.fillStyle = CHART_COLORS.textPrimary || '#0f172a';
    ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';

    const monthStarts = new Map();
    allCells.forEach(cell => {
      const monthKey = `${cell.date.getFullYear()}-${cell.date.getMonth()}`;
      if (!monthStarts.has(monthKey)) {
        const weekOffset = Math.floor((cell.date.getTime() - startSunday.getTime()) / (7 * 24 * 60 * 60 * 1000));
        monthStarts.set(monthKey, {
          weekOffset,
          month: cell.date.toLocaleString('en-US', { month: 'short' }),
          year: cell.date.getFullYear(),
        });
      }
    });

    monthStarts.forEach(({ weekOffset, month }) => {
      const x = offsetX + labelWidth + weekOffset * (cellWidth + cellGap) + cellWidth / 2;
      const y = actualHeaderY - 6;
      ctx.fillText(month, x, y);
    });

    // Draw legend along bottom
    const legendY = actualHeaderY + gridHeight + 14;
    const legendWidth = Math.min(Math.max(280, Math.floor(gridWidth * 0.5)), 520);
    const legendX = offsetX + labelWidth + Math.max(0, (gridWidth - legendWidth) / 2);
    const scheme = colorSchemes[colorScheme] || colorSchemes.blue;

    for (let i = 0; i < scheme.length - 1; i++) {
      const x = legendX + (i / (scheme.length - 1)) * legendWidth;
      const w = legendWidth / (scheme.length - 1);

      const gradient = ctx.createLinearGradient(x, legendY, x + w, legendY);
      gradient.addColorStop(0, scheme[i].color);
      gradient.addColorStop(1, scheme[i + 1].color);

      ctx.fillStyle = gradient;
      ctx.fillRect(x, legendY, w + 1, 10);
    }

    // Legend border
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.8)';
    ctx.lineWidth = 1;
    ctx.strokeRect(legendX, legendY, legendWidth, 10);

    // Legend labels
    ctx.fillStyle = CHART_COLORS.text || '#64748b';
    ctx.font = '500 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText('Low', legendX - 10, legendY + 5);

    ctx.textAlign = 'left';
    ctx.fillText('High', legendX + legendWidth + 10, legendY + 5);

    // Metric title above legend
    const metricLabels = {
      auth_count: 'Authentication Volume',
      risk_score: 'Risk Score Intensity',
      anomaly: 'Anomaly Activity',
    };
    ctx.fillStyle = CHART_COLORS.textPrimary || '#0f172a';
    ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(metricLabels[metric] || metric, legendX + legendWidth / 2, legendY - 8);

  }, [heatmapData, height, colorScheme, hoveredCell, resizeTick, metric, colorSchemes, getColorInfoForValue]);

  // Handle mouse move for tooltip
  const handleMouseMove = (e) => {
    if (!showTooltip) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const { cellWidth, cellHeight, cellGap, labelWidth, headerHeight, offsetX, startSunday, allCells } = layoutRef.current;

    for (const cell of allCells) {
      const dayOfWeek = cell.date.getDay();
      const weekOffset = Math.floor((cell.date.getTime() - startSunday.getTime()) / (7 * 24 * 60 * 60 * 1000));

      const cellX = offsetX + labelWidth + weekOffset * (cellWidth + cellGap);
      const cellY = headerHeight + dayOfWeek * (cellHeight + cellGap);

      if (x >= cellX && x <= cellX + cellWidth && y >= cellY && y <= cellY + cellHeight) {
        setHoveredCell(cell);

        if (tooltipRef.current) {
          tooltipRef.current.style.left = `${e.clientX + 14}px`;
          tooltipRef.current.style.top = `${e.clientY - 55}px`;
          tooltipRef.current.style.display = 'block';

          const metricLabels = {
            auth_count: 'Authentications',
            risk_score: 'Risk Score',
            anomaly: 'Anomalies',
          };
          const rawVal = cell.raw[metric] !== undefined ? cell.raw[metric] : cell.value;
          const displayVal = typeof rawVal === 'number'
            ? (Number.isInteger(rawVal) ? rawVal.toLocaleString() : rawVal.toFixed(1))
            : rawVal;

          const isAnom = cell.isAnomaly;
          const statusBadge = isAnom
            ? `<span style="background: #fee2e2; color: #dc2626; padding: 2px 6px; border-radius: 4px; font-weight: 600; font-size: 11px;">⚠️ ANOMALY DETECTED</span>`
            : cell.hasActivity
            ? `<span style="background: #dcfce7; color: #15803d; padding: 2px 6px; border-radius: 4px; font-weight: 500; font-size: 11px;">Normal Activity</span>`
            : `<span style="background: #f1f5f9; color: #64748b; padding: 2px 6px; border-radius: 4px; font-weight: 500; font-size: 11px;">No Activity</span>`;

          tooltipRef.current.innerHTML = `
            <div style="font-weight: 700; color: #0f172a; margin-bottom: 4px;">${cell.date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</div>
            <div style="margin-bottom: 4px;">${statusBadge}</div>
            <div style="color: #475569; font-size: 12px;">${metricLabels[metric] || metric}: <strong style="color: #0f172a;">${displayVal}</strong></div>
            ${cell.raw.risk_score !== undefined ? `<div style="color: #475569; font-size: 12px;">Risk Score: <strong style="color: ${cell.raw.risk_score >= 60 ? '#dc2626' : '#0f172a'};">${Number(cell.raw.risk_score).toFixed(1)}</strong></div>` : ''}
            ${onCellClick ? `<div style="font-size: 10px; color: #2563eb; margin-top: 4px;">Click to inspect day</div>` : ''}
          `;
        }
        return;
      }
    }

    setHoveredCell(null);
    if (tooltipRef.current) {
      tooltipRef.current.style.display = 'none';
    }
  };

  const handleClick = (e) => {
    if (!onCellClick) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const { cellWidth, cellHeight, cellGap, labelWidth, headerHeight, offsetX, startSunday, allCells } = layoutRef.current;

    for (const cell of allCells) {
      const dayOfWeek = cell.date.getDay();
      const weekOffset = Math.floor((cell.date.getTime() - startSunday.getTime()) / (7 * 24 * 60 * 60 * 1000));

      const cellX = offsetX + labelWidth + weekOffset * (cellWidth + cellGap);
      const cellY = headerHeight + dayOfWeek * (cellHeight + cellGap);

      if (x >= cellX && x <= cellX + cellWidth && y >= cellY && y <= cellY + cellHeight) {
        onCellClick(cell.raw);
        return;
      }
    }
  };

  if (loading) {
    return (
      <div className="heatmap-container" style={{ height, minHeight: height }} role="img" aria-label={ariaLabel}>
        <div className="d-flex align-items-center justify-content-center h-100">
          <div className="text-center">
            <div className="spinner-border text-primary mb-3" role="status" style={{ width: '2rem', height: '2rem' }}>
              <span className="visually-hidden">Loading heatmap...</span>
            </div>
            <p className="text-secondary mb-0">Loading activity heatmap...</p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="heatmap-container" style={{ height, minHeight: height }} role="img" aria-label={`${ariaLabel} - Error loading data`}>
        <div className="d-flex align-items-center justify-content-center h-100">
          <div className="text-center p-4">
            <svg className="mb-3" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ color: CHART_COLORS.high || '#ef4444' }}>
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="12" y1="8" x2="12" y2="12"></line>
              <line x1="12" y1="16" x2="12.01" y2="16"></line>
            </svg>
            <p className="text-danger mb-1">Failed to load heatmap</p>
            <p className="text-secondary small">{error}</p>
          </div>
        </div>
      </div>
    );
  }

  if (!data || data.length === 0) {
    return (
      <div className="heatmap-container" style={{ height, minHeight: height }} role="img" aria-label={`${ariaLabel} - No data available`}>
        <div className="d-flex align-items-center justify-content-center h-100">
          <div className="text-center p-4">
            <svg className="mb-3" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ color: CHART_COLORS.text || '#94a3b8' }}>
              <rect x="3" y="3" width="7" height="7" rx="1"></rect>
              <rect x="14" y="3" width="7" height="7" rx="1"></rect>
              <rect x="3" y="14" width="7" height="7" rx="1"></rect>
              <rect x="14" y="14" width="7" height="7" rx="1"></rect>
            </svg>
            <p className="text-secondary mb-0">No activity data available</p>
          </div>
        </div>
      </div>
    );
  }

  const { activeDaysCount, totalDays, peakDay, dateRange } = heatmapData;
  const rangeStr = dateRange
    ? `${dateRange.start.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} – ${dateRange.end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
    : '';

  return (
    <div
      ref={containerRef}
      className="heatmap-container d-flex flex-column"
      style={{
        height: 'auto',
        minHeight: height,
        position: 'relative',
        width: '100%',
        overflowX: 'auto',
        overflowY: 'visible',
        padding: '8px 12px',
      }}
      role="img"
      aria-label={ariaLabel}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => {
        setHoveredCell(null);
        if (tooltipRef.current) tooltipRef.current.style.display = 'none';
      }}
      onClick={handleClick}
    >
      {/* Telemetry Summary Strip */}
      <div
        className="d-flex flex-wrap align-items-center justify-content-between gap-2 px-3 py-1 mb-1 border rounded"
        style={{ background: 'var(--bg-tertiary, #f8fafc)', fontSize: '0.8125rem' }}
      >
        <div className="d-flex align-items-center gap-3">
          <span><strong className="text-secondary">Range:</strong> <span className="fw-semibold text-dark">{rangeStr}</span></span>
          <span><strong className="text-secondary">Active Days:</strong> <span className="badge bg-primary-subtle text-primary border border-primary-subtle fw-semibold">{activeDaysCount} / {totalDays}</span></span>
          {peakDay && (
            <span><strong className="text-secondary">Peak:</strong> <span className="fw-semibold text-dark">{peakDay.value.toLocaleString()} ({peakDay.date})</span></span>
          )}
        </div>
        <div>
          <span className="text-secondary">Metric:</span> <span className="badge bg-light text-dark border ms-1 text-capitalize">{metric.replace('_', ' ')}</span>
        </div>
      </div>

      {/* Canvas */}
      <div className="d-flex align-items-start justify-content-center flex-grow-1" style={{ width: '100%' }}>
        <canvas ref={canvasRef} style={{ display: 'block', maxWidth: '100%' }} />
      </div>

      {/* Floating Tooltip */}
      <div
        ref={tooltipRef}
        className="heatmap-tooltip"
        style={{
          position: 'fixed',
          display: 'none',
          background: '#ffffff',
          border: '1px solid #cbd5e1',
          borderRadius: '8px',
          padding: '8px 12px',
          fontSize: '12px',
          color: '#0f172a',
          pointerEvents: 'none',
          zIndex: 1000,
          boxShadow: '0 4px 14px rgba(0,0,0,0.12)',
        }}
        aria-hidden="true"
      />
    </div>
  );
};

UserActivityHeatmap.propTypes = {
  data: PropTypes.arrayOf(PropTypes.shape({
    date: PropTypes.oneOfType([PropTypes.string, PropTypes.instanceOf(Date)]).isRequired,
    auth_count: PropTypes.number,
    risk_score: PropTypes.number,
    anomaly_detected: PropTypes.bool,
  })),
  title: PropTypes.string,
  height: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  metric: PropTypes.oneOf(['auth_count', 'risk_score', 'anomaly']),
  colorScheme: PropTypes.oneOf(['blue', 'green', 'red', 'purple']),
  showTooltip: PropTypes.bool,
  loading: PropTypes.bool,
  error: PropTypes.string,
  onCellClick: PropTypes.func,
  'aria-label': PropTypes.string,
};

export default UserActivityHeatmap;
