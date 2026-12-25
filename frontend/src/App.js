import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import './App.css';
// Import pages
import Dashboard from './pages/Dashboard';
import UsersPage from './pages/UsersPage';
import UserDetailPage from './pages/UserDetailPage';
import AnomaliesPage from './pages/AnomaliesPage';
import ExplanationPage from './pages/ExplanationPage';
import ModelsPage from './pages/ModelsPage';

function App() {
  return (
    <Router>
      <div className="App">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/users" element={<UsersPage />} />
          <Route path="/users/:userId" element={<UserDetailPage />} />
          <Route path="/anomalies" element={<AnomaliesPage />} />
          <Route path="/explanations" element={<ExplanationPage />} />
          <Route path="/explanations/:userId" element={<ExplanationPage />} />
          <Route path="/explanations/:userId/:date" element={<ExplanationPage />} />
          <Route path="/models" element={<ModelsPage />} />
          <Route path="*" element={
            <div className="page-container">
              <div className="container-fluid py-5 text-center">
                <h1 className="display-1 text-secondary">404</h1>
                <h2 className="mb-3">Page Not Found</h2>
                <p className="text-secondary mb-4">The requested page could not be found.</p>
                <a href="/" className="btn btn-primary">Return to Dashboard</a>
              </div>
            </div>
          } />
        </Routes>
      </div>
    </Router>
  );
}

export default App;