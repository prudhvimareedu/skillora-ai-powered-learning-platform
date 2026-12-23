import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Receipt,
  Settings,
  Sparkles,
  Sun,
  UserCircle,
  X,
} from 'lucide-react';
import { Logo } from '../components/Logo';
import { useApp } from '../contexts/AppContext';
import { useActivityTracker } from '../hooks/useActivityTracker';
import { api } from '../services/api';
import { prefetchRoute } from '../routes/prefetch';

export function UserLayout() {
  const { user, settings, updatePreferences, logout, t } = useApp();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState({ unread_count: 0, items: [] });

  useActivityTracker(Boolean(user && user.role === 'user'));

  const loadNotifications = async () => {
    try {
      const res = await api.get('/api/notifications');
      setNotifications(res.data);
    } catch {
      // ignore transient error
    }
  };

  useEffect(() => {
    loadNotifications();
  }, []);

  const handleMarkAllRead = async () => {
    try {
      await api.post('/api/notifications/read-all');
      loadNotifications();
    } catch {
      // ignore
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const navItems = [
    { to: '/dashboard', label: t('navDashboard'), icon: LayoutDashboard, end: true },
    { to: '/dashboard/tools', label: t('navAITools'), icon: Sparkles },
    { to: '/dashboard/plans', label: t('navPlans'), icon: CreditCard },
    { to: '/dashboard/payments', label: t('navPaymentHistory'), icon: Receipt },
    { to: '/dashboard/settings', label: t('navSettings'), icon: Settings },
    { to: '/dashboard/help', label: t('navHelp'), icon: HelpCircle },
    { to: '/dashboard/account', label: t('navAccount'), icon: UserCircle },
  ];

  return (
    <div className="app-shell">
      <div className={`sidebar-overlay ${mobileOpen ? 'open' : ''}`} onClick={() => setMobileOpen(false)} />

      <aside className={`sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
        <div className="sidebar-header">
          <Link to="/dashboard" onClick={() => setMobileOpen(false)}>
            <Logo size={34} showText={!collapsed} showTagline={!collapsed} />
          </Link>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => setCollapsed((c) => !c)}
            aria-label="Toggle sidebar"
            style={{ padding: 6 }}
          >
            {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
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
                title={item.label}
              >
                <Icon size={19} style={{ flexShrink: 0 }} />
                <span className="hide-collapsed">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <button className="nav-item" onClick={handleLogout} title={t('logout')}>
            <LogOut size={19} style={{ flexShrink: 0 }} />
            <span className="hide-collapsed">{t('logout')}</span>
          </button>
        </div>
      </aside>

      <div className={`main-area ${collapsed ? 'sidebar-collapsed' : ''}`}>
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="btn btn-ghost btn-sm mobile-menu-btn"
              onClick={() => setMobileOpen((o) => !o)}
              aria-label="Open menu"
            >
              {mobileOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
            <span className="badge badge-purple topbar-plan-badge">
              <span>{user?.subscription?.plan_name || 'Free'}</span>
              <span className="hide-xs"> Plan</span>
            </span>
          </div>

          <div className="topbar-right">
            <button
              className="btn btn-ghost btn-sm topbar-icon-btn"
              onClick={() => updatePreferences({ language: settings.language === 'en' ? 'te' : 'en' })}
              title="Switch Language"
            >
              {settings.language === 'en' ? 'తెలుగు' : 'EN'}
            </button>
            <button
              className="btn btn-ghost btn-sm topbar-icon-btn"
              onClick={() => updatePreferences({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
              aria-label="Toggle theme"
            >
              {settings.theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button
              className="btn btn-ghost btn-sm topbar-icon-btn"
              onClick={() => {
                setNotifOpen((o) => !o);
                if (!notifOpen) loadNotifications();
              }}
              aria-label="Notifications"
              style={{ position: 'relative' }}
            >
              <Bell size={18} />
              {notifications.unread_count > 0 && (
                <span
                  style={{
                    position: 'absolute',
                    top: 2,
                    right: 4,
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: '#ef4444',
                  }}
                />
              )}
            </button>

            {notifOpen && (
              <div
                className="card"
                style={{
                  position: 'absolute',
                  top: 46,
                  right: 0,
                  width: 320,
                  maxWidth: '90vw',
                  maxHeight: 380,
                  overflowY: 'auto',
                  padding: 16,
                  zIndex: 60,
                  boxShadow: 'var(--shadow)',
                }}
              >
                <div className="card-header" style={{ marginBottom: 10 }}>
                  <strong style={{ fontSize: '0.92rem' }}>Notifications</strong>
                  <button className="btn btn-ghost btn-sm" onClick={handleMarkAllRead}>
                    Mark all read
                  </button>
                </div>
                {notifications.items.length === 0 ? (
                  <p className="subtle">No notifications yet.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {notifications.items.slice(0, 8).map((n) => (
                      <div
                        key={n.id}
                        style={{
                          padding: 10,
                          borderRadius: 10,
                          background: n.is_read ? 'transparent' : 'var(--bg-hover)',
                          border: '1px solid var(--border)',
                        }}
                      >
                        <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{n.title}</div>
                        <div className="subtle" style={{ fontSize: '0.8rem' }}>{n.message}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <Link
              to="/dashboard/account"
              className="topbar-profile-pill"
              aria-label={user?.full_name?.trim() || 'User Account'}
              title={user?.full_name?.trim() || 'User Account'}
            >
              <span
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: '50%',
                  background: 'var(--gradient-brand)',
                  color: '#fff',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {(user?.full_name || 'User').charAt(0).toUpperCase()}
              </span>
              <span className="hide-xs topbar-profile-name">
                {user?.full_name?.trim() ? user.full_name.trim().split(' ')[0] : 'User'}
              </span>
            </Link>
          </div>
        </header>

        <main className="page-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
