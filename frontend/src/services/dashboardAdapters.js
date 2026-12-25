/**
 * Adapters that normalise the /dashboard/chart/* and /dashboard/heatmap/*
 * API responses into the shapes the dashboard components consume.
 *
 * The backend returns Chart.js-style envelopes
 *   { chart_type, title, data: { labels, datasets, ... }, last_updated }
 * while the components expect plain arrays / count objects. Each adapter:
 *   1. passes through data that is already in the component's shape,
 *   2. prefers the richer fields the backend now adds (data.rows, data.daily),
 *   3. falls back to converting the legacy envelope,
 *   4. never throws - it returns an empty array/object instead.
 */

const RISK_LEVELS = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

/** -> [{ date, total_anomalies, low_count, medium_count, high_count, critical_count, critical_anomalies }] */
export const toTrendRows = (payload) => {
  if (Array.isArray(payload)) return payload;

  // Try payload.data.rows (wrapped format e.g. ChartData.response)
  const rows = payload?.data?.rows;
  if (Array.isArray(rows)) return rows;

  // Try payload.rows (unwrapped format)
  if (Array.isArray(payload?.rows)) return payload.rows;

  // Convert from chart format: payload.data.labels + payload.data.datasets[0].data
  const labels = payload?.data?.labels;
  const series = payload?.data?.datasets?.[0]?.data;
  if (Array.isArray(labels) && Array.isArray(series)) {
    return labels.map((date, i) => ({ date, total_anomalies: Number(series[i]) || 0 }));
  }

  return [];
};

/** -> { LOW, MEDIUM, HIGH, CRITICAL } counts */
export const toRiskCounts = (payload) => {
  if (payload && typeof payload === 'object' && !Array.isArray(payload) && RISK_LEVELS.some((k) => k in payload)) {
    return payload; // already in the expected shape
  }

  const labels = payload?.data?.labels;
  const values = payload?.data?.datasets?.[0]?.data;
  if (Array.isArray(labels) && Array.isArray(values)) {
    const counts = {};
    labels.forEach((label, i) => {
      counts[String(label).toUpperCase()] = Number(values[i]) || 0;
    });
    return counts;
  }
  return {};
};

/** -> [{ date, auth_count, risk_score, anomaly }] one row per calendar day */
export const toHeatmapRows = (payload) => {
  if (Array.isArray(payload)) return payload;

  const daily = payload?.data?.daily;
  if (Array.isArray(daily)) return daily;

  // Legacy envelope: users x dates matrix of auth counts -> sum per date.
  const dates = payload?.data?.dates;
  const matrix = payload?.data?.activity_matrix;
  if (Array.isArray(dates) && Array.isArray(matrix)) {
    return dates.map((date, j) => ({
      date,
      auth_count: matrix.reduce((sum, row) => sum + (Number(row?.[j]) || 0), 0),
    }));
  }
  return [];
};
