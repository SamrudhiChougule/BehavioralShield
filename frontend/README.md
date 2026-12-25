# BehavioralShield Frontend

This is the frontend for the BehavioralShield - Explainable Temporal UEBA for Insider-Threat Detection system.

## Overview

The frontend is a React application built with Create React App that provides a user interface for monitoring user behavior, detecting anomalies, and viewing explanations for security events.

## Features Implemented

### Enhanced User Interface
- Modern, responsive design using React Bootstrap
- Improved navigation with intuitive layout
- Dark/light theme aware components
- Interactive tables with sorting, filtering, and search capabilities
- Card-based layout for better information presentation
- Tooltips and hover effects for better user experience

### Progressive Web App (PWA) Features
- Service worker implementation for offline caching
- Web app manifest for installable PWA experience
- Offline fallback page for when network is unavailable
- Background synchronization capabilities
- Push notification support

### Dashboard Improvements
- Enhanced metrics display with visual indicators
- Risk distribution visualization with progress bars
- Top risky users list with badges and details
- Security trends table with color-coded risk levels
- Auto-refresh capability for real-time data
- Responsive layout that works on mobile and desktop

### User Management
- Advanced search functionality (by user ID, first/last name)
- Multi-level filtering (risk level, time period)
- Column sorting with visual indicators
- Bulk actions and quick view options
- Detailed user profile with timeline analytics
- Authentication pattern visualization

### Anomalies Detection
- Real-time anomaly listing with filtering options
- Sort by date, risk score, user ID, etc.
- Risk level filtering (Low, Medium, High, Critical)
- Time period filtering (1 day, 7 days, 30 days, etc.)
- Direct links to view explanations for each anomaly

### Explanation System
- Detailed explanation views with feature analysis
- Risk score breakdown and user information
- Top contributing features with deviation analysis
- Investigation recommendations and next steps
- Clean, readable format for security analysts

### Technical Improvements
- Service worker for offline functionality and caching
- Manifest for PWA installation capabilities
- Offline fallback page for poor network conditions
- Background sync for data reconciliation
- Optimized API calls with proper error handling
- Loading states and error boundaries throughout
- Responsive design that works on all device sizes

## Available Pages

1. **Dashboard** (`/`) - Main overview with key metrics and analytics
2. **Users** (`/users`) - Enhanced user management with search, filter, sort
3. **User Details** (`/users/:userId`) - Detailed view of individual user activity
4. **Anomalies** (`/anomalies`) - Anomaly detection results with filtering
5. **Explanations** (`/explanations/:userId/:date`) - Detailed explanations for security events

## Design Principles

- **User-Centric**: Interface designed for security analysts and administrators
- **Responsive**: Works seamlessly on desktop, tablet, and mobile devices
- **Accessible**: Follows accessibility guidelines for better usability
- **Performant**: Optimized for fast loading and smooth interactions
- **Maintainable**: Clean code structure with separation of concerns
- **Scalable**: Designed to handle growing amounts of data and users

## Technology Stack

- React 18.2.0
- React Bootstrap 5.3.8
- React Router DOM 6.8.0
- Redux Toolkit 1.9.0
- Axios 1.4.0
- Date-fns 2.29.3
- Chart.js 4.2.1 (for future chart implementations)
- Service Workers for PWA functionality

## Getting Started

To run the frontend locally:

1. Make sure you have Node.js and npm installed
2. Install dependencies: `npm install`
3. Start the development server: `npm start`
4. The app will be available at `http://localhost:3000`

For production builds:

1. Build the app: `npm run build`
2. For PWA build: `npm run build-pwa` (requires sw-precache)

## Environment Variables

The frontend uses the following environment variables (set in `.env` file):

- `REACT_APP_API_URL`: Base URL for the backend API (defaults to http://localhost:8000/api)

## Security Features

- Protected routes and authentication-ready structure
- Input sanitization and validation
- Secure API communication with axios
- XSS protection through React's built-in mechanisms
- CSP ready for production deployment

## Future Enhancements

- Real-time updates using WebSockets or Server-Sent Events
- Advanced data visualization with D3.js or Chart.js
- Role-based access control (RBAC)
- Export capabilities (PDF, CSV, Excel)
- Multi-language support (i18n)
- Dark mode toggle
- Customizable dashboard widgets
- Advanced filtering and segmentation options

---
Last Updated: September 2026
Version: 0.1.0