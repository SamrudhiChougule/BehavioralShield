import axios from 'axios';

// Create axios instance with base URL from environment
const apiClient = axios.create({
  baseURL: process.env.REACT_APP_API_URL || 'http://localhost:8001/api',
  timeout: 10000,
});

// Request interceptors
apiClient.interceptors.request.use(
  (config) => {
    // Add auth token if available
    const token = localStorage.getItem('accessToken');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptors
apiClient.interceptors.response.use(
  (response) => {
    return response;
  },
  (error) => {
    // Handle common errors
    if (error.response) {
      // Server responded with error status
      console.error(`API Error: ${error.response.status} - ${error.response.data}`);
    } else if (error.request) {
      // No response received
      console.error('API Error: No response received');
    } else {
      // Other errors
      console.error('API Error:', error.message);
    }
    return Promise.reject(error);
  }
);

// API service functions
const apiService = {
  // Health
  getHealth: () => apiClient.get('/health'),
  getInfo: () => apiClient.get('/info'),

  // Users
  getUsers: (params) => apiClient.get('/users', { params }),
  getUser: (userId) => apiClient.get(`/users/${userId}`),
  getUserFeatures: (userId, date) =>
    apiClient.get(`/users/${userId}/features`, { params: { date } }),
  getUserTimeline: (userId, params = 90) =>
    apiClient.get(`/users/${userId}/timeline`, {
      params: typeof params === 'object' && params !== null ? params : { days: params }
    }),

  // Anomalies
  getAnomalies: (params) => apiClient.get('/anomalies', { params }),
  getRecentAnomalies: (params) => apiClient.get('/anomalies/recent', { params }),
  getUserAnomalies: (userId, params) =>
    apiClient.get(`/anomalies/${userId}`, { params }),

  // Explanations
  generateExplanation: (data) => apiClient.post('/explanations', data),
  getExplanation: (userId, date) => {
    if (date && date !== 'undefined' && date !== 'null' && date !== 'latest') {
      const cleanDate = date.includes('T') ? date.split('T')[0] : date;
      return apiClient.get(`/explanations/${userId}/${cleanDate}`);
    }
    return apiClient.get(`/explanations/${userId}`);
  },
  getUserExplanations: (userId, params) =>
    apiClient.get(`/explanations/${userId}/recent`, { params }),

  // Models
  getModels: (params) => apiClient.get('/models', { params }),
  getModel: (modelId) => apiClient.get(`/models/${modelId}`),
  getModelMetrics: (modelId) => apiClient.get(`/models/${modelId}/metrics`),
  trainModel: (params) => apiClient.post('/models/train', { params }),
  getCurrentModelStatus: () => apiClient.get('/models/status/current'),

  // Dashboard
  getDashboardSummary: () => apiClient.get('/dashboard/summary'),
  getAnomalyTrendChart: (params) => apiClient.get('/dashboard/chart/anomaly-trend', { params }),
  getRiskDistributionChart: () => apiClient.get('/dashboard/chart/risk-distribution'),
  getUserActivityChart: (userId, params) =>
    apiClient.get(`/dashboard/chart/user-activity/${userId}`, { params }),
  getUserActivityHeatmap: (params) =>
    apiClient.get('/dashboard/heatmap/user-activity', { params })
};

export default apiService;