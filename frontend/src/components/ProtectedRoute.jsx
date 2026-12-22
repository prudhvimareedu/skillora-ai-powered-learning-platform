import React from 'react';
import { Navigate } from 'react-router-dom';
import { Wrench } from 'lucide-react';
import { useApp } from '../contexts/AppContext';

export function ProtectedUserRoute({ children }) {
  const { user, authLoading, platformConfig } = useApp();

  if (authLoading) {
    return (
      <div className="loading-screen">
        <div className="spinner" />
        <p className="muted">Loading your workspace...</p>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'admin') return <Navigate to="/admin" replace />;

  if (platformConfig.maintenance_mode) {
    return (
      <div className="loading-screen" style={{ padding: 24, textAlign: 'center' }}>
        <div className="stat-icon" style={{ width: 64, height: 64, borderRadius: 18 }}>
          <Wrench size={30} />
        </div>
        <h1 style={{ fontSize: '1.8rem' }}>Scheduled Maintenance</h1>
        <p className="muted" style={{ maxWidth: 460 }}>
          {platformConfig.maintenance_message || 'Skillora is currently undergoing maintenance. Please check back shortly.'}
        </p>
      </div>
    );
  }
  return children;
}

export function ProtectedAdminRoute({ children }) {
  const { user, authLoading } = useApp();

  if (authLoading) {
    return (
      <div className="loading-screen">
        <div className="spinner" />
        <p className="muted">Verifying administrator access...</p>
      </div>
    );
  }
  if (!user || user.role !== 'admin') return <Navigate to="/login?role=admin" replace />;
  return children;
}
