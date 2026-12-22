import React, { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  CreditCard,
  LayoutGrid,
  LogOut,
  Menu,
  Moon,
  Receipt,
  Settings,
  Shield,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { Logo } from '../components/Logo';
import { useApp } from '../contexts/AppContext';

export function AdminLayout() {
  const { user, settings, updatePreferences, logout } = useApp();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/login?role=admin');
  };

  const navItems = [
    { to: '/admin', label: 'Overview', icon: LayoutGrid, end: true },
    { to: '/admin/users', label: 'User Management', icon: Users },
    { to: '/admin/subscriptions', label: 'Subscriptions', icon: CreditCard },
    { to: '/admin/transactions', label: 'Transactions', icon: Receipt },
    { to: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
    { to: '/admin/settings', label: 'Admin Settings', icon: Settings },
  ];

  const isDark = settings.theme === 'dark';

  return (
    <div className="app-shell admin-shell">
      <div className={`sidebar-overlay ${mobileOpen ? 'open' : ''}`} onClick={() => setMobileOpen(false)} />

      <aside className={`sidebar sidebar-admin ${mobileOpen ? 'mobile-open' : ''}`}>
        <div className="sidebar-header">
          <Link to="/admin" onClick={() => setMobileOpen(false)}>
            <Logo size={32} lightText={isDark} showText showTagline={false} />
          </Link>
          <span className="badge badge-blue" style={{ fontSize: '0.68rem' }}>
            <Shield size={11} /> ADMIN
          </span>
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="admin-user-meta">
            <div className="admin-user-name">{user?.full_name || 'Administrator'}</div>
            <div className="admin-user-email">{user?.email || ''}</div>
          </div>
          <button className="nav-item" onClick={handleLogout}>
            <LogOut size={18} />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button
              className="btn btn-ghost btn-sm mobile-menu-btn"
              onClick={() => setMobileOpen((o) => !o)}
              aria-label="Toggle admin menu"
            >
              {mobileOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
            <strong style={{ fontSize: '0.95rem' }}>Skillora SaaS Administration</strong>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="badge badge-amber hide-xs">Simulated Revenue Mode</span>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => updatePreferences({ theme: isDark ? 'light' : 'dark' }, true)}
              aria-label="Toggle theme"
              title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {isDark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </header>
        <main className="page-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
