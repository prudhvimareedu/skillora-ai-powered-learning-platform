import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BrainCircuit,
  Clock,
  Crown,
  FileSearch,
  FileText,
  MessageSquareCode,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../../contexts/AppContext';
import { api, getErrorMessage } from '../../services/api';
import { CountUp } from '../../components/CountUp';

const PIE_COLORS = ['#1e4d6b', '#1f6f68', '#5a627a', '#b68a3e'];

function formatDuration(seconds) {
  const s = Math.max(0, Number(seconds) || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

export function DashboardOverview() {
  const { t, showToast, refreshUser } = useApp();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/api/dashboard/summary');
      setData(res.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const dismissOnboarding = async () => {
    try {
      await api.post('/api/profile/complete-onboarding');
      setData((prev) => (prev ? { ...prev, onboarding_completed: true } : prev));
      refreshUser();
      showToast('Welcome aboard! You are all set.', 'success');
    } catch {
      // ignore
    }
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }} aria-busy="true">
        <div className="skeleton skeleton-title" />
        <div className="grid-4">
          <div className="skeleton skeleton-card" />
          <div className="skeleton skeleton-card" />
          <div className="skeleton skeleton-card" />
          <div className="skeleton skeleton-card" />
        </div>
        <div className="grid-2">
          <div className="skeleton skeleton-panel" />
          <div className="skeleton skeleton-panel" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="card">
        <div className="alert alert-danger">{error || t('error')}</div>
        <button className="btn btn-primary" onClick={load}>{t('retry')}</button>
      </div>
    );
  }

  const tools = [
    { key: 'chat', title: t('toolChatTitle'), to: '/dashboard/tools/chat', icon: MessageSquareCode, color: '#1e4d6b' },
    { key: 'resume', title: t('toolResumeTitle'), to: '/dashboard/tools/resume', icon: FileSearch, color: '#1f6f68' },
    { key: 'summarizer', title: t('toolSummarizerTitle'), to: '/dashboard/tools/summarizer', icon: FileText, color: '#5a627a' },
    { key: 'interview', title: t('toolInterviewTitle'), to: '/dashboard/tools/interview', icon: BrainCircuit, color: '#9c732e' },
  ];

  const isFree = data.subscription.plan_code === 'free';

  return (
    <div>
      {!data.onboarding_completed && (
        <div className="glass-card" style={{ padding: 20, marginBottom: 22, borderColor: 'rgba(124,58,237,0.45)', background: 'var(--gradient-soft)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <div>
              <h3 style={{ fontSize: '1.1rem', marginBottom: 4 }}>🎉 Welcome to Skillora, {data.user_name}!</h3>
              <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>
                Start by chatting with our AI Assistant, analyzing your resume, summarizing notes, or running a mock interview.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <Link to="/dashboard/tools" className="btn btn-primary btn-sm">Explore AI Tools</Link>
              <button className="btn btn-secondary btn-sm" onClick={dismissOnboarding}>Got it</button>
            </div>
          </div>
        </div>
      )}

      <div className="page-header">
        <div>
          <h1 className="page-title">{t('welcomeBack')}, <span className="gradient-text">{data.user_name || 'User'}</span></h1>
          <p className="muted" style={{ marginTop: 6, marginBottom: 0 }}>
            {t('tagline')} — Your live learning progress and AI quota overview.
          </p>
        </div>
        {isFree && (
          <Link to="/dashboard/plans" className="btn btn-primary">
            <Crown size={16} /> {t('upgradePlan')}
          </Link>
        )}
      </div>

      {/* Stat Cards */}
      <div className="grid-4" style={{ marginBottom: 22 }}>
        <div className="card stat-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="subtle">{t('currentPlan')}</span>
            <div className="stat-icon"><Crown size={20} /></div>
          </div>
          <div className="stat-value">{data.subscription.plan_name}</div>
          <div className="subtle">
            {data.subscription.expires_at
              ? `${t('expiresOn')}: ${new Date(data.subscription.expires_at).toLocaleDateString()}`
              : t('noExpiry')}
          </div>
        </div>

        <div className="card stat-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="subtle">{t('activeTime')}</span>
            <div className="stat-icon"><Clock size={20} /></div>
          </div>
          <div className="stat-value">{formatDuration(data.metrics.total_active_seconds)}</div>
          <div className="subtle">Today: {formatDuration(data.metrics.today_active_seconds)}</div>
        </div>

        <div className="card stat-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="subtle">{t('aiRequests')}</span>
            <div className="stat-icon"><Sparkles size={20} /></div>
          </div>
          <div className="stat-value"><CountUp value={data.metrics.total_ai_requests} /></div>
          <div className="subtle">{t('todayRequests')}: {data.metrics.today_requests}</div>
        </div>

        <div className="card stat-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="subtle">{t('weekRequests')}</span>
            <div className="stat-icon"><Activity size={20} /></div>
          </div>
          <div className="stat-value"><CountUp value={data.metrics.week_requests} /></div>
          <div className="subtle">Successful AI operations</div>
        </div>
      </div>

      {/* Quick Access + Remaining Quotas */}
      <div className="card" style={{ marginBottom: 22 }}>
        <div className="card-header">
          <h2 className="card-title">{t('quickAccess')}</h2>
          <Link to="/dashboard/tools" className="btn btn-ghost btn-sm">
            View all <ArrowRight size={14} />
          </Link>
        </div>
        <div className="grid-4">
          {tools.map((tool) => {
            const Icon = tool.icon;
            const u = data.usage[tool.key] || { used: 0, limit: 0, remaining: 0, period: 'daily' };
            const pct = u.limit > 0 ? Math.min(100, Math.round((u.used / u.limit) * 100)) : 0;
            return (
              <Link
                key={tool.key}
                to={tool.to}
                className="glass-card card-interactive"
                style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 12,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: `${tool.color}22`,
                      color: tool.color,
                    }}
                  >
                    <Icon size={21} />
                  </div>
                  <span className="badge badge-slate">{u.period === 'daily' ? 'Daily' : 'Monthly'}</span>
                </div>
                <div style={{ fontWeight: 700, fontSize: '0.96rem' }}>{tool.title}</div>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', marginBottom: 5 }}>
                    <span className="subtle">{u.used}/{u.limit} used</span>
                    <span style={{ fontWeight: 600, color: u.remaining > 0 ? '#10b981' : '#f87171' }}>
                      {u.remaining} {t('remaining')}
                    </span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Charts */}
      <div className="grid-2" style={{ marginBottom: 22 }}>
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">{t('dailyActivity')}</h3>
            <span className="subtle">Active mins & AI requests</span>
          </div>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <AreaChart data={data.charts.daily_activity}>
                <defs>
                  <linearGradient id="actGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1e4d6b" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#1e4d6b" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis dataKey="label" stroke="var(--chart-tick)" fontSize={12} />
                <YAxis stroke="var(--chart-tick)" fontSize={12} />
                <Tooltip contentStyle={{ background: 'var(--bg-card-solid)', border: '1px solid var(--border)', borderRadius: 10 }} />
                <Area type="monotone" dataKey="minutes" name="Active Minutes" stroke="#1e4d6b" fill="url(#actGrad)" strokeWidth={2} />
                <Area type="monotone" dataKey="requests" name="AI Requests" stroke="#1f6f68" fill="transparent" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">{t('weeklyActivity')}</h3>
          </div>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <BarChart data={data.charts.weekly_activity}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis dataKey="week" stroke="var(--chart-tick)" fontSize={12} />
                <YAxis stroke="var(--chart-tick)" fontSize={12} />
                <Tooltip contentStyle={{ background: 'var(--bg-card-solid)', border: '1px solid var(--border)', borderRadius: 10 }} />
                <Bar dataKey="minutes" name="Active Mins" fill="#1e4d6b" radius={[6, 6, 0, 0]} />
                <Bar dataKey="requests" name="AI Requests" fill="#4ba39a" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">{t('toolUsage')}</h3>
          </div>
          {data.metrics.total_ai_requests === 0 ? (
            <div style={{ padding: '44px 20px', textAlign: 'center' }} className="muted">
              <Zap size={28} style={{ marginBottom: 10, opacity: 0.6 }} />
              <p style={{ margin: 0 }}>Use any AI tool to see your breakdown chart here.</p>
            </div>
          ) : (
            <div style={{ width: '100%', height: 240 }}>
              <ResponsiveContainer>
                <PieChart>
                  <Pie
                    data={data.charts.tool_usage.filter((x) => x.count > 0)}
                    dataKey="count"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={88}
                    paddingAngle={4}
                  >
                    {data.charts.tool_usage.filter((x) => x.count > 0).map((entry, idx) => (
                      <Cell key={entry.tool} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ background: 'var(--bg-card-solid)', border: '1px solid var(--border)', borderRadius: 10 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">{t('recentActivity')}</h3>
          </div>
          {data.recent_activities.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>No activity recorded yet. Start exploring the four AI tools!</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {data.recent_activities.slice(0, 7).map((act, i) => (
                <div
                  key={`${act.timestamp}-${i}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1px solid var(--border)',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{act.title}</div>
                    <div className="subtle" style={{ fontSize: '0.76rem' }}>
                      {new Date(act.timestamp).toLocaleString()}
                    </div>
                  </div>
                  <span className={`badge ${act.status === 'success' ? 'badge-green' : 'badge-red'}`}>
                    {act.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
