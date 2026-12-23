import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  CreditCard,
  Inbox,
  IndianRupee,
  Receipt,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, getErrorMessage } from '../../services/api';
import { CountUp } from '../../components/CountUp';

const COLORS = ['#1e4d6b', '#1f6f68', '#5a627a', '#b68a3e', '#4c7ea0'];

export function AdminOverview() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/api/admin/overview')
      .then((res) => setData(res.data))
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }} aria-busy="true">
        <div className="skeleton skeleton-title" />
        <div className="grid-3">
          <div className="skeleton skeleton-card" />
          <div className="skeleton skeleton-card" />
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
    return <div className="alert alert-danger">{error || 'Could not load overview.'}</div>;
  }

  const c = data.cards;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Admin Overview</h1>
          <p className="muted" style={{ marginTop: 6, marginBottom: 0 }}>
            Live metrics calculated directly from database records.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Link to="/admin/users" className="btn btn-primary btn-sm"><UserPlus size={15} /> Manage Users</Link>
          <Link to="/admin/subscriptions" className="btn btn-secondary btn-sm"><CreditCard size={15} /> Subscriptions</Link>
          <Link to="/admin/transactions" className="btn btn-secondary btn-sm"><Receipt size={15} /> Transactions</Link>
        </div>
      </div>

      {/* New Enquiries Notification Indicator */}
      {c.new_enquiries > 0 && (
        <div className="alert alert-info" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Inbox size={18} />
            You have <strong>{c.new_enquiries}</strong> new / unreviewed contact {c.new_enquiries === 1 ? 'enquiry' : 'enquiries'}.
          </span>
          <Link to="/admin/enquiries" className="btn btn-primary btn-sm">Review Enquiries</Link>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid-3" style={{ marginBottom: 22 }}>
        <div className="card stat-card">
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span className="subtle">Total Users</span>
            <Users size={18} color="#818cf8" />
          </div>
          <div className="stat-value"><CountUp value={c.total_users} /></div>
        </div>
        <div className="card stat-card">
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span className="subtle">Active Users</span>
            <UserCheck size={18} color="#34d399" />
          </div>
          <div className="stat-value"><CountUp value={c.active_users} /></div>
        </div>
        <div className="card stat-card">
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span className="subtle">Free Users</span>
            <Activity size={18} color="#94a3b8" />
          </div>
          <div className="stat-value"><CountUp value={c.free_users} /></div>
        </div>
        <div className="card stat-card">
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span className="subtle">Paid Subscribers</span>
            <CreditCard size={18} color="#a78bfa" />
          </div>
          <div className="stat-value"><CountUp value={c.paid_subscribers} /></div>
        </div>
        <div className="card stat-card">
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span className="subtle">Total Simulated Revenue</span>
            <IndianRupee size={18} color="#fbbf24" />
          </div>
          <div className="stat-value"><CountUp value={c.total_simulated_revenue} decimals={2} prefix="₹" /></div>
          <span className="badge badge-amber" style={{ alignSelf: 'flex-start' }}>Simulated</span>
        </div>
        <div className="card stat-card">
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span className="subtle">AI Requests</span>
            <Sparkles size={18} color="#38bdf8" />
          </div>
          <div className="stat-value"><CountUp value={c.total_ai_requests} /></div>
          <span className="subtle">Top tool: {data.most_used_tool?.name || 'N/A'}</span>
        </div>
      </div>

      {/* Charts */}
      <div className="grid-2" style={{ marginBottom: 22 }}>
        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 14 }}>User Registration Growth (14 Days)</h3>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <LineChart data={data.charts.registration_growth}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis dataKey="label" stroke="var(--chart-tick)" fontSize={12} />
                <YAxis stroke="var(--chart-tick)" fontSize={12} allowDecimals={false} />
                <Tooltip contentStyle={{ background: 'var(--bg-card-solid)', border: '1px solid var(--border)', borderRadius: 10 }} />
                <Line type="monotone" dataKey="users" stroke="#1e4d6b" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 14 }}>Simulated Revenue Growth (14 Days)</h3>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <AreaChart data={data.charts.revenue_growth}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis dataKey="label" stroke="var(--chart-tick)" fontSize={12} />
                <YAxis stroke="var(--chart-tick)" fontSize={12} />
                <Tooltip contentStyle={{ background: 'var(--bg-card-solid)', border: '1px solid var(--border)', borderRadius: 10 }} />
                <Area type="monotone" dataKey="revenue" stroke="#1f6f68" fill="rgba(31,111,104,0.18)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 14 }}>Subscription Plan Distribution</h3>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <PieChart>
                <Pie data={data.charts.plan_distribution} dataKey="count" nameKey="name" innerRadius={50} outerRadius={85} paddingAngle={4}>
                  {data.charts.plan_distribution.map((entry, idx) => (
                    <Cell key={entry.code} fill={COLORS[idx % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ background: 'var(--bg-card-solid)', border: '1px solid var(--border)', borderRadius: 10 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 14 }}>AI Tool Usage</h3>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <BarChart data={data.charts.ai_usage}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis dataKey="name" stroke="var(--chart-tick)" fontSize={12} />
                <YAxis stroke="var(--chart-tick)" fontSize={12} allowDecimals={false} />
                <Tooltip contentStyle={{ background: 'var(--bg-card-solid)', border: '1px solid var(--border)', borderRadius: 10 }} />
                <Bar dataKey="count" fill="#1e4d6b" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent Tables */}
      <div className="grid-3">
        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 12 }}>Recent Users</h3>
          {data.recent_users.length === 0 ? (
            <p className="subtle">No registered users yet.</p>
          ) : (
            data.recent_users.map((u) => (
              <div key={u.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
                <Link to={`/admin/users/${u.id}`} style={{ fontWeight: 600, fontSize: '0.9rem' }}>{u.full_name}</Link>
                <div className="subtle" style={{ fontSize: '0.78rem' }}>{u.email}</div>
              </div>
            ))
          )}
        </div>

        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 12 }}>Recent Transactions</h3>
          {data.recent_transactions.length === 0 ? (
            <p className="subtle">No transactions yet.</p>
          ) : (
            data.recent_transactions.map((t) => (
              <div key={t.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>{t.plan_name}</div>
                  <div className="subtle" style={{ fontSize: '0.74rem' }}>{t.transaction_uid}</div>
                </div>
                <span className={`badge ${t.status === 'success' ? 'badge-green' : 'badge-red'}`}>
                  ₹{Number(t.amount_inr).toFixed(0)}
                </span>
              </div>
            ))
          )}
        </div>

        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 12 }}>Recent Admin Activity</h3>
          {data.recent_admin_activities.length === 0 ? (
            <p className="subtle">No admin logs yet.</p>
          ) : (
            data.recent_admin_activities.map((l) => (
              <div key={l.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
                <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{l.action.replace(/_/g, ' ')}</div>
                <div className="subtle" style={{ fontSize: '0.74rem' }}>{new Date(l.created_at).toLocaleString()}</div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
