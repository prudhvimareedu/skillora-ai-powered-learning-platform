import React, { useEffect, useState } from 'react';
import { Download, Edit3, Plus, Power } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { api, API_BASE_URL, getErrorMessage, tokenStorage } from '../../services/api';

export function AdminSubscriptionsPage() {
  const { showToast } = useApp();
  const [plans, setPlans] = useState([]);
  const [subscribers, setSubscribers] = useState([]);
  const [assignForm, setAssignForm] = useState({ user_id: '', plan_code: 'pro', event_type: 'admin_assigned', notes: '' });
  const [editingPlan, setEditingPlan] = useState(null);

  const load = async () => {
    try {
      const [pRes, sRes] = await Promise.all([
        api.get('/api/admin/subscriptions/plans'),
        api.get('/api/admin/subscriptions/subscribers'),
      ]);
      setPlans(pRes.data.plans || []);
      setSubscribers(sRes.data.subscribers || []);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSavePlan = async (e) => {
    e.preventDefault();
    const payload = {
      ...editingPlan,
      price_inr: Number(editingPlan.price_inr),
      duration_days: Number(editingPlan.duration_days),
      chat_daily_limit: Number(editingPlan.chat_daily_limit),
      resume_monthly_limit: Number(editingPlan.resume_monthly_limit),
      summarizer_daily_limit: Number(editingPlan.summarizer_daily_limit),
      interview_daily_limit: Number(editingPlan.interview_daily_limit),
      features: typeof editingPlan.features === 'string'
        ? editingPlan.features.split('\n').map((s) => s.trim()).filter(Boolean)
        : editingPlan.features,
    };
    try {
      if (editingPlan.id) await api.put(`/api/admin/subscriptions/plans/${editingPlan.id}`, payload);
      else await api.post('/api/admin/subscriptions/plans', payload);
      showToast('Plan saved successfully.', 'success');
      setEditingPlan(null);
      load();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleToggle = async (id) => {
    try {
      await api.post(`/api/admin/subscriptions/plans/${id}/toggle`);
      load();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleAssign = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/api/admin/subscriptions/assign', {
        ...assignForm,
        user_id: Number(assignForm.user_id),
      });
      showToast(res.data.message, 'success');
      setAssignForm({ user_id: '', plan_code: 'pro', event_type: 'admin_assigned', notes: '' });
      load();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Subscription Management</h1>
          <p className="muted" style={{ marginTop: 6, marginBottom: 0 }}>
            Edit plans safely (active subscriptions keep their purchase-time snapshots). Manual assignments create zero revenue.
          </p>
        </div>
        <button
          className="btn btn-primary btn-sm"
          onClick={() =>
            setEditingPlan({
              code: '',
              name: '',
              description: '',
              price_inr: 49,
              duration_days: 30,
              chat_daily_limit: 50,
              resume_monthly_limit: 10,
              summarizer_daily_limit: 30,
              interview_daily_limit: 3,
              features: '',
              is_recommended: false,
              is_active: true,
              sort_order: 10,
            })
          }
        >
          <Plus size={15} /> Create Plan
        </button>
      </div>

      <div className="grid-4" style={{ marginBottom: 22 }}>
        {plans.map((p) => (
          <div key={p.id} className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <strong>{p.name}</strong>
              <span className={`badge ${p.is_active ? 'badge-green' : 'badge-red'}`}>
                {p.is_active ? 'Active' : 'Disabled'}
              </span>
            </div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, marginBottom: 6 }}>₹{Math.round(p.price_inr)}/mo</div>
            <div className="subtle" style={{ fontSize: '0.8rem', marginBottom: 10 }}>
              Chat: {p.chat_daily_limit}/d • Resume: {p.resume_monthly_limit}/m<br />
              Summary: {p.summarizer_daily_limit}/d • Interview: {p.interview_daily_limit}/d<br />
              Subscribers: <strong>{p.subscribers_count}</strong>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => setEditingPlan({ ...p, features: (p.features || []).join('\n') })}
              >
                <Edit3 size={14} /> Edit
              </button>
              {p.code !== 'free' && (
                <button className="btn btn-ghost btn-sm" onClick={() => handleToggle(p.id)} title="Toggle Active">
                  <Power size={14} />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="grid-2">
        <form onSubmit={handleAssign} className="card">
          <h3 className="card-title" style={{ marginBottom: 12 }}>Manual Subscription Assignment</h3>
          <p className="subtle" style={{ marginBottom: 14 }}>Does not create payment transactions or count toward simulated revenue.</p>
          <div className="form-group">
            <label className="form-label">Select User</label>
            <select className="select" required value={assignForm.user_id} onChange={(e) => setAssignForm({ ...assignForm, user_id: e.target.value })}>
              <option value="">Choose a user...</option>
              {subscribers.map((s) => (
                <option key={s.user_id} value={s.user_id}>{s.full_name} ({s.email}) — {s.plan_name}</option>
              ))}
            </select>
          </div>
          <div className="grid-2" style={{ gap: 10 }}>
            <div className="form-group">
              <label className="form-label">Target Plan</label>
              <select className="select" value={assignForm.plan_code} onChange={(e) => setAssignForm({ ...assignForm, plan_code: e.target.value })}>
                {plans.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Action Type</label>
              <select className="select" value={assignForm.event_type} onChange={(e) => setAssignForm({ ...assignForm, event_type: e.target.value })}>
                <option value="admin_assigned">Assign</option>
                <option value="admin_upgraded">Upgrade</option>
                <option value="admin_downgraded">Downgrade</option>
              </select>
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Notes</label>
            <input className="input" value={assignForm.notes} onChange={(e) => setAssignForm({ ...assignForm, notes: e.target.value })} />
          </div>
          <button className="btn btn-primary">Apply Assignment</button>
        </form>

        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 12 }}>Subscribers ({subscribers.length})</h3>
          <div className="table-wrap" style={{ maxHeight: 330, overflowY: 'auto' }}>
            <table className="table">
              <thead>
                <tr><th>User</th><th>Plan</th><th>Expires</th></tr>
              </thead>
              <tbody>
                {subscribers.map((s) => (
                  <tr key={s.user_id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{s.full_name}</div>
                      <div className="subtle" style={{ fontSize: '0.75rem' }}>{s.email}</div>
                    </td>
                    <td><span className="badge badge-purple">{s.plan_name}</span></td>
                    <td style={{ fontSize: '0.8rem' }}>{s.expires_at ? new Date(s.expires_at).toLocaleDateString() : 'Free'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {editingPlan && (
        <div className="modal-backdrop" onClick={() => setEditingPlan(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: 16 }}>{editingPlan.id ? `Edit ${editingPlan.name}` : 'Create Plan'}</h2>
            <form onSubmit={handleSavePlan}>
              <div className="grid-2" style={{ gap: 10 }}>
                <div className="form-group">
                  <label className="form-label">Code</label>
                  <input className="input" required disabled={Boolean(editingPlan.id)} value={editingPlan.code} onChange={(e) => setEditingPlan({ ...editingPlan, code: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Name</label>
                  <input className="input" required value={editingPlan.name} onChange={(e) => setEditingPlan({ ...editingPlan, name: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Price (INR)</label>
                  <input className="input" type="number" min="0" step="0.01" required value={editingPlan.price_inr} onChange={(e) => setEditingPlan({ ...editingPlan, price_inr: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Duration (days)</label>
                  <input className="input" type="number" min="1" required value={editingPlan.duration_days} onChange={(e) => setEditingPlan({ ...editingPlan, duration_days: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Chat / day</label>
                  <input className="input" type="number" min="0" value={editingPlan.chat_daily_limit} onChange={(e) => setEditingPlan({ ...editingPlan, chat_daily_limit: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Resume / month</label>
                  <input className="input" type="number" min="0" value={editingPlan.resume_monthly_limit} onChange={(e) => setEditingPlan({ ...editingPlan, resume_monthly_limit: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Summary / day</label>
                  <input className="input" type="number" min="0" value={editingPlan.summarizer_daily_limit} onChange={(e) => setEditingPlan({ ...editingPlan, summarizer_daily_limit: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Interview / day</label>
                  <input className="input" type="number" min="0" value={editingPlan.interview_daily_limit} onChange={(e) => setEditingPlan({ ...editingPlan, interview_daily_limit: e.target.value })} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Features (one per line)</label>
                <textarea className="textarea" style={{ minHeight: 80 }} value={editingPlan.features} onChange={(e) => setEditingPlan({ ...editingPlan, features: e.target.value })} />
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button className="btn btn-primary">Save Plan</button>
                <button type="button" className="btn btn-secondary" onClick={() => setEditingPlan(null)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminTransactionsPage() {
  const { showToast } = useApp();
  const [data, setData] = useState({ total_simulated_revenue: 0, transactions: [] });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const load = async () => {
    try {
      const res = await api.get('/api/admin/transactions', { params: { search, status: statusFilter } });
      setData(res.data);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, [statusFilter]);

  const exportCsv = async () => {
    const token = tokenStorage.getAccess();
    const res = await fetch(`${API_BASE_URL}/api/admin/transactions/export/csv`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'skillora-transactions.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Transactions</h1>
          <p className="muted" style={{ marginTop: 6, marginBottom: 0 }}>
            Total Simulated Revenue (Successful only): <strong>₹{Number(data.total_simulated_revenue).toFixed(2)}</strong>
          </p>
        </div>
        <button className="btn btn-secondary btn-sm" onClick={exportCsv}>
          <Download size={15} /> Export CSV
        </button>
      </div>

      <div className="card" style={{ marginBottom: 18, padding: 14, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <input className="input" style={{ flex: 1, minWidth: 200 }} placeholder="Search transaction ID or user..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="select" style={{ width: 150 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All Status</option>
          <option value="success">Success</option>
          <option value="failed">Failed</option>
          <option value="cancelled">Cancelled</option>
          <option value="pending">Pending</option>
        </select>
        <button className="btn btn-primary btn-sm" onClick={load}>Filter</button>
      </div>

      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap" style={{ border: 'none' }}>
          <table className="table">
            <thead>
              <tr>
                <th>Transaction ID</th>
                <th>User</th>
                <th>Plan</th>
                <th>Amount</th>
                <th>Method</th>
                <th>Date</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {data.transactions.length === 0 ? (
                <tr><td colSpan={7} style={{ textAlign: 'center', padding: 32 }} className="muted">No transactions found.</td></tr>
              ) : (
                data.transactions.map((t) => (
                  <tr key={t.id}>
                    <td style={{ fontFamily: 'monospace', fontSize: '0.82rem' }}>{t.transaction_uid}</td>
                    <td><strong>{t.user_name}</strong><div className="subtle" style={{ fontSize: '0.75rem' }}>{t.user_email}</div></td>
                    <td>{t.plan_name}</td>
                    <td>₹{Number(t.amount_inr).toFixed(2)}</td>
                    <td>{t.payment_method.toUpperCase()}</td>
                    <td>{new Date(t.created_at).toLocaleString()}</td>
                    <td>
                      <span className={`badge ${t.status === 'success' ? 'badge-green' : t.status === 'pending' ? 'badge-amber' : 'badge-red'}`}>
                        {t.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
