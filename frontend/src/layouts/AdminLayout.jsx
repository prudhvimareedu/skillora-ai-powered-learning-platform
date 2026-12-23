import React, { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  CreditCard,
  Inbox,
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
import { api } from '../services/api';
import { prefetchRoute } from '../routes/prefetch';

export function AdminLayout() {
  const { user, settings, updatePreferences, logout } = useApp();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadEnquiries, setUnreadEnquiries] = useState(0);

  const loadUnread = useCallback(() => {
    api
      .get('/api/admin/enquiries/summary')
      .then((res) => setUnreadEnquiries(res.data?.unread || 0))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadUnread();
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) {
        loadUnread();
      }
    }, 30000);
    window.addEventListener('skillora:enquiries-updated', loadUnread);
    return () => {
      clearInterval(timer);
      window.removeEventListener('skillora:enquiries-updated', loadUnread);
    };
  }, [loadUnread]);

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
    { to: '/admin/enquiries', label: 'Enquiries', icon: Inbox, badge: unreadEnquiries },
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
                onMouseEnter={() => prefetchRoute(item.to)}
                onFocus={() => prefetchRoute(item.to)}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              >
                <Icon size={18} />
                <span>{item.label}</span>
                {item.badge > 0 && (
                  <span className="nav-badge-count" aria-label={`${item.badge} unreviewed enquiries`}>
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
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
          <div className="topbar-left" style={{ minWidth: 0 }}>
            <button
              className="btn btn-ghost btn-sm mobile-menu-btn"
              onClick={() => setMobileOpen((o) => !o)}
              aria-label="Toggle admin menu"
            >
              {mobileOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
            <strong style={{ fontSize: '0.95rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              Skillora <span className="hide-xs">SaaS </span>Admin<span className="hide-xs">istration</span>
            </strong>
          </div>
          <div className="topbar-right">
            <span className="badge badge-amber hide-xs">Simulated Revenue Mode</span>
            <button
              className="btn btn-ghost btn-sm topbar-icon-btn"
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
