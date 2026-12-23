import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Ban,
  CheckCircle,
  Download,
  Eye,
  Mail,
  Shield,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { PasswordInput } from '../../components/PasswordInput';
import { api, downloadAuthenticatedFile, getErrorMessage } from '../../services/api';

export function AdminUsersPage() {
  const { showToast } = useApp();
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [plan, setPlan] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState('created_at');
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ full_name: '', email: '', password: '', plan_code: 'free' });

  const load = async () => {
    try {
      const res = await api.get('/api/admin/users', {
        params: { search, plan, status: statusFilter, sort_by: sortBy },
      });
      setUsers(res.data.users || []);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, [plan, statusFilter, sortBy]);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post('/api/admin/users', form);
      showToast('User created successfully.', 'success');
      setCreateOpen(false);
      setForm({ full_name: '', email: '', password: '', plan_code: 'free' });
      load();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleAction = async (u, action) => {
    const label = { block: 'block', unblock: 'unblock', delete: 'soft-delete', reset: 'send a password reset email to' }[action];
    if (!window.confirm(`Are you sure you want to ${label} ${u.email}?`)) return;
    try {
      if (action === 'block') await api.post(`/api/admin/users/${u.id}/block`);
      if (action === 'unblock') await api.post(`/api/admin/users/${u.id}/unblock`);
      if (action === 'delete') await api.delete(`/api/admin/users/${u.id}`);
      if (action === 'reset') {
        const res = await api.post(`/api/admin/users/${u.id}/send-reset`);
        showToast(res.data?.message || `Password reset email sent to ${u.email}.`, res.data?.email_sent === false ? 'warning' : 'success');
        load();
        return;
      }
      showToast(`Action completed for ${u.email}.`, 'success');
      load();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const exportCsv = async () => {
    try {
      await downloadAuthenticatedFile('/api/admin/users/export/csv', 'skillora-users.csv');
      showToast('Users CSV exported.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not export users CSV.'), 'error');
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">User Management</h1>
          <p className="muted" style={{ marginTop: 6, marginBottom: 0 }}>
            Search, filter, manage status, export CSV, and inspect aggregate profiles.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn btn-secondary btn-sm" onClick={exportCsv}>
            <Download size={15} /> Export CSV
          </button>
          <button className="btn btn-primary btn-sm" onClick={() => setCreateOpen(true)}>
            <UserPlus size={15} /> Add New User
          </button>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 18, padding: 16 }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input
            className="input"
            style={{ flex: 1, minWidth: 200 }}
            placeholder="Search by name, email, or User ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load()}
          />
          <select className="select" style={{ width: 150 }} value={plan} onChange={(e) => setPlan(e.target.value)}>
            <option value="">All Plans</option>
            <option value="free">Free</option>
            <option value="starter">Starter</option>
            <option value="pro">Pro</option>
            <option value="premium">Premium</option>
          </select>
          <select className="select" style={{ width: 140 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Status</option>
            <option value="active">Active</option>
            <option value="blocked">Blocked</option>
          </select>
          <select className="select" style={{ width: 150 }} value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
            <option value="created_at">Sort: Joined</option>
            <option value="name">Sort: Name</option>
            <option value="email">Sort: Email</option>
          </select>
          <button className="btn btn-primary btn-sm" onClick={load}>Search</button>
        </div>
      </div>

      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap" style={{ border: 'none' }}>
          <table className="table">
            <thead>
              <tr>
                <th>User ID</th>
                <th>Name</th>
                <th>Email</th>
                <th>Plan</th>
                <th>Joined</th>
                <th>Last Login</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 32 }} className="muted">
                    No matching users found.
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id}>
                    <td style={{ fontFamily: 'monospace', fontSize: '0.82rem' }}>{u.public_id}</td>
                    <td><strong>{u.full_name}</strong></td>
                    <td>{u.email}</td>
                    <td><span className="badge badge-purple">{u.plan_name}</span></td>
                    <td>{new Date(u.joined_at).toLocaleDateString()}</td>
                    <td>{u.last_login_at ? new Date(u.last_login_at).toLocaleDateString() : 'Never'}</td>
                    <td>
                      <span className={`badge ${u.status === 'active' ? 'badge-green' : 'badge-red'}`}>
                        {u.status}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <Link to={`/admin/users/${u.id}`} className="btn btn-ghost btn-sm" title="View Details"><Eye size={15} /></Link>
                        <button className="btn btn-ghost btn-sm" title="Send Password Reset" onClick={() => handleAction(u, 'reset')}><Mail size={15} /></button>
                        {u.status === 'active' ? (
                          <button className="btn btn-ghost btn-sm" title="Block User" style={{ color: '#fbbf24' }} onClick={() => handleAction(u, 'block')}><Ban size={15} /></button>
                        ) : (
                          <button className="btn btn-ghost btn-sm" title="Unblock User" style={{ color: '#34d399' }} onClick={() => handleAction(u, 'unblock')}><CheckCircle size={15} /></button>
                        )}
                        <button className="btn btn-ghost btn-sm" title="Soft Delete" style={{ color: '#f87171' }} onClick={() => handleAction(u, 'delete')}><Trash2 size={15} /></button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {createOpen && (
        <div className="modal-backdrop" onClick={() => setCreateOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: 18 }}>Add New User</h2>
            <form onSubmit={handleCreate}>
              <div className="form-group">
                <label className="form-label">Full Name</label>
                <input className="input" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">Email</label>
                <input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">Temporary Password</label>
                <PasswordInput placeholder="Min 6 characters" minLength={6} required autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">Initial Plan (Manual Assignment — No Payment Record)</label>
                <select className="select" value={form.plan_code} onChange={(e) => setForm({ ...form, plan_code: e.target.value })}>
                  <option value="free">Free</option>
                  <option value="starter">Starter</option>
                  <option value="pro">Pro</option>
                  <option value="premium">Premium</option>
                </select>
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button className="btn btn-primary">Create User</button>
                <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminUserDetailPage() {
  const { userId } = useParams();
  const navigate = useNavigate();
  const { showToast } = useApp();
  const [data, setData] = useState(null);
  const [editName, setEditName] = useState('');

  const load = async () => {
    try {
      const res = await api.get(`/api/admin/users/${userId}`);
      setData(res.data);
      setEditName(res.data.user.full_name);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, [userId]);

  if (!data) {
    return (
      <div className="loading-screen" style={{ minHeight: '45vh' }}>
        <div className="spinner" />
      </div>
    );
  }

  const u = data.user;

  const handleSaveName = async () => {
    try {
      await api.put(`/api/admin/users/${u.id}`, { full_name: editName });
      showToast('User name updated.', 'success');
      load();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <button className="btn btn-ghost btn-sm" onClick={() => navigate('/admin/users')} style={{ marginBottom: 8 }}>
            <ArrowLeft size={15} /> Back to Users
          </button>
          <h1 className="page-title">{u.full_name}</h1>
          <div className="subtle">{u.public_id} • {u.email}</div>
        </div>
        <span className={`badge ${u.status === 'active' ? 'badge-green' : 'badge-red'}`}>{u.status}</span>
      </div>

      <div className="alert alert-info">
        <Shield size={17} /> <span>{data.privacy_notice}</span>
      </div>

      <div className="grid-3" style={{ marginBottom: 20 }}>
        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 12 }}>Account Profile</h3>
          <div className="form-group">
            <label className="form-label">Full Name</label>
            <div style={{ display: 'flex', gap: 6 }}>
              <input className="input" value={editName} onChange={(e) => setEditName(e.target.value)} />
              <button className="btn btn-primary btn-sm" onClick={handleSaveName}>Save</button>
            </div>
          </div>
          <div className="subtle">Joined: {new Date(u.joined_at).toLocaleString()}</div>
          <div className="subtle">Last Login: {u.last_login_at ? new Date(u.last_login_at).toLocaleString() : 'Never'}</div>
          <div className="subtle">Mobile: {u.mobile_number || 'Not provided'}</div>
        </div>

        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 12 }}>Current Subscription</h3>
          <div className="stat-value" style={{ fontSize: '1.4rem' }}>{data.subscription.plan_name}</div>
          <div className="subtle">₹{Number(data.subscription.price_inr).toFixed(2)} • {data.subscription.status}</div>
          <div className="subtle" style={{ marginTop: 6 }}>
            Expires: {data.subscription.expires_at ? new Date(data.subscription.expires_at).toLocaleString() : 'No expiry (Free)'}
          </div>
        </div>

        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 12 }}>AI Usage Counts</h3>
          <div>Chat: <strong>{data.ai_stats.chat}</strong></div>
          <div>Resume Analyzer: <strong>{data.ai_stats.resume}</strong></div>
          <div>Text Summarizer: <strong>{data.ai_stats.summarizer}</strong></div>
          <div>Interview Prep: <strong>{data.ai_stats.interview}</strong></div>
          <div className="subtle" style={{ marginTop: 6 }}>Active time: {Math.round(data.ai_stats.total_active_seconds / 60)} min</div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 12 }}>Subscription History</h3>
          {data.subscription_history.length === 0 ? <p className="subtle">None.</p> : data.subscription_history.map((h) => (
            <div key={h.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--border)', fontSize: '0.86rem' }}>
              <strong>{h.plan_name}</strong> — {h.event_type.replace(/_/g, ' ')}
              <div className="subtle">{new Date(h.created_at).toLocaleString()}</div>
            </div>
          ))}
        </div>

        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 12 }}>Payment History</h3>
          {data.payment_history.length === 0 ? <p className="subtle">No payments.</p> : data.payment_history.map((t) => (
            <div key={t.transaction_uid} style={{ padding: '8px 0', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem' }}>
              <div>
                <strong>{t.plan_name}</strong>
                <div className="subtle">{t.transaction_uid}</div>
              </div>
              <span className={`badge ${t.status === 'success' ? 'badge-green' : 'badge-red'}`}>
                ₹{Number(t.amount_inr).toFixed(2)} ({t.status})
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
