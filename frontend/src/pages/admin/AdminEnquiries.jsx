import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Eye,
  Inbox,
  Mail,
  MessageSquareText,
  Send,
  X,
} from 'lucide-react';
import { CountUp } from '../../components/CountUp';
import { useApp } from '../../contexts/AppContext';
import { api, getErrorMessage } from '../../services/api';

const CATEGORIES = [
  'General Enquiry',
  'Technical Support',
  'Account Issues',
  'Subscription and Billing',
  'AI Tools Support',
  'Feedback and Suggestions',
  'Other',
];
const STATUSES = ['New', 'In Progress', 'Resolved', 'Closed'];
const PRIORITIES = ['Low', 'Medium', 'High'];

function statusBadgeClass(status) {
  if (status === 'New') return 'badge-purple';
  if (status === 'In Progress') return 'badge-blue';
  if (status === 'Resolved') return 'badge-green';
  return 'badge-slate';
}

function priorityBadgeClass(priority) {
  if (priority === 'High') return 'badge-red';
  if (priority === 'Medium') return 'badge-amber';
  return 'badge-slate';
}

export function AdminEnquiriesPage() {
  const { showToast } = useApp();
  const [summary, setSummary] = useState({ total: 0, new: 0, in_progress: 0, resolved: 0, unread: 0, email_configured: false });
  const [list, setList] = useState({ enquiries: [], total: 0, page: 1, total_pages: 1 });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const [active, setActive] = useState(null);
  const [editStatus, setEditStatus] = useState('New');
  const [editPriority, setEditPriority] = useState('Medium');
  const [editNotes, setEditNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [replyText, setReplyText] = useState('');
  const [sendEmailFlag, setSendEmailFlag] = useState(true);
  const [replying, setReplying] = useState(false);

  const loadData = async (targetPage = page) => {
    setLoading(true);
    try {
      const [sumRes, listRes] = await Promise.all([
        api.get('/api/admin/enquiries/summary'),
        api.get('/api/admin/enquiries', {
          params: {
            search,
            status: statusFilter,
            category: categoryFilter,
            priority: priorityFilter,
            page: targetPage,
            page_size: 10,
          },
        }),
      ]);
      setSummary(sumRes.data);
      setList(listRes.data);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(page);
  }, [page, statusFilter, categoryFilter, priorityFilter]);

  const openDetail = async (id) => {
    try {
      const res = await api.get(`/api/admin/enquiries/${id}`);
      setActive(res.data);
      setEditStatus(res.data.status);
      setEditPriority(res.data.priority);
      setEditNotes(res.data.admin_notes || '');
      setReplyText('');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleSaveUpdate = async (override = {}) => {
    if (!active) return;
    setSaving(true);
    try {
      const payload = {
        status: override.status ?? editStatus,
        priority: override.priority ?? editPriority,
        admin_notes: override.admin_notes ?? editNotes,
        is_reviewed: override.is_reviewed ?? true,
      };
      const res = await api.patch(`/api/admin/enquiries/${active.id}`, payload);
      setActive(res.data);
      setEditStatus(res.data.status);
      setEditPriority(res.data.priority);
      setEditNotes(res.data.admin_notes || '');
      showToast('Enquiry updated.', 'success');
      window.dispatchEvent(new Event('skillora:enquiries-updated'));
      loadData(page);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReply = async (e) => {
    e.preventDefault();
    if (!active || !replyText.trim() || replying) return;
    setReplying(true);
    try {
      const res = await api.post(`/api/admin/enquiries/${active.id}/reply`, {
        reply_message: replyText.trim(),
        send_email: sendEmailFlag,
      });
      setActive(res.data.enquiry);
      setReplyText('');
      if (res.data.email_status === 'sent') {
        showToast('Reply saved and emailed via Resend API!', 'success');
      } else if (res.data.email_status === 'not_configured') {
        showToast(res.data.email_error || 'Reply saved in database (Resend API not configured — email not sent).', 'warning');
      } else if (res.data.email_status === 'failed') {
        showToast(`Reply saved in database, but email was not delivered. ${res.data.email_error || ''}`.trim(), 'warning');
      } else {
        showToast('Reply saved in database.', 'success');
      }
      window.dispatchEvent(new Event('skillora:enquiries-updated'));
      loadData(page);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setReplying(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Enquiries</h1>
          <p className="muted" style={{ marginTop: 6, marginBottom: 0 }}>
            Manage contact enquiries submitted by visitors and registered users.
          </p>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid-4" style={{ marginBottom: 20 }}>
        <div className="card stat-card">
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span className="subtle">Total Enquiries</span>
            <Inbox size={18} color="#1e4d6b" />
          </div>
          <div className="stat-value"><CountUp value={summary.total} /></div>
        </div>
        <div className="card stat-card">
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span className="subtle">New / Unreviewed</span>
            <Mail size={18} color="#5a627a" />
          </div>
          <div className="stat-value"><CountUp value={summary.unread} /></div>
          <span className="subtle">New status: {summary.new}</span>
        </div>
        <div className="card stat-card">
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span className="subtle">In Progress</span>
            <Clock size={18} color="#1f6f68" />
          </div>
          <div className="stat-value"><CountUp value={summary.in_progress} /></div>
        </div>
        <div className="card stat-card">
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span className="subtle">Resolved</span>
            <CheckCircle2 size={18} color="#1b7f5a" />
          </div>
          <div className="stat-value"><CountUp value={summary.resolved} /></div>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="card" style={{ padding: 16, marginBottom: 18 }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input
            className="input"
            style={{ flex: 1, minWidth: 210 }}
            placeholder="Search by ID, name, email, or subject..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (setPage(1), loadData(1))}
          />
          <select className="select" style={{ width: 145 }} value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
            <option value="">All Status</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select className="select" style={{ width: 185 }} value={categoryFilter} onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }}>
            <option value="">All Categories</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select className="select" style={{ width: 135 }} value={priorityFilter} onChange={(e) => { setPriorityFilter(e.target.value); setPage(1); }}>
            <option value="">All Priorities</option>
            {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <button className="btn btn-primary btn-sm" onClick={() => { setPage(1); loadData(1); }}>Search</button>
        </div>
      </div>

      {/* Table */}
      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap" style={{ border: 'none' }}>
          <table className="table">
            <thead>
              <tr>
                <th>Enquiry ID</th>
                <th>Name</th>
                <th>Email</th>
                <th>Subject</th>
                <th>Category</th>
                <th>Date</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={9} style={{ textAlign: 'center', padding: 32 }}><div className="spinner" style={{ margin: '0 auto' }} /></td></tr>
              ) : list.enquiries.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: 40 }} className="muted">
                    <Inbox size={30} style={{ opacity: 0.45, marginBottom: 8 }} />
                    <div>No enquiries found matching your criteria.</div>
                  </td>
                </tr>
              ) : (
                list.enquiries.map((e) => (
                  <tr
                    key={e.id}
                    className={e.status === 'New' || !e.is_reviewed ? 'enquiry-row-new' : ''}
                    style={{ cursor: 'pointer' }}
                    onClick={() => openDetail(e.id)}
                  >
                    <td style={{ fontFamily: 'monospace', fontSize: '0.82rem', fontWeight: 600 }}>
                      {e.enquiry_uid}
                      {!e.is_reviewed && <span className="badge badge-purple" style={{ marginLeft: 6, fontSize: '0.65rem' }}>NEW</span>}
                    </td>
                    <td><strong>{e.full_name}</strong></td>
                    <td>{e.email}</td>
                    <td style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.subject}</td>
                    <td><span className="subtle" style={{ fontSize: '0.82rem' }}>{e.category}</span></td>
                    <td style={{ fontSize: '0.82rem' }}>{new Date(e.created_at).toLocaleDateString()}</td>
                    <td><span className={`badge ${priorityBadgeClass(e.priority)}`}>{e.priority}</span></td>
                    <td><span className={`badge ${statusBadgeClass(e.status)}`}>{e.status}</span></td>
                    <td onClick={(ev) => ev.stopPropagation()}>
                      <button className="btn btn-secondary btn-sm" onClick={() => openDetail(e.id)}>
                        <Eye size={14} /> View
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {list.total_pages > 1 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px', borderTop: '1px solid var(--border)' }}>
            <span className="subtle">Page {list.page} of {list.total_pages} ({list.total} total)</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
              <button className="btn btn-secondary btn-sm" disabled={page >= list.total_pages} onClick={() => setPage((p) => p + 1)}>Next</button>
            </div>
          </div>
        )}
      </div>

      {/* Individual Enquiry Detail Modal */}
      {active && (
        <div className="modal-backdrop" onClick={() => setActive(null)}>
          <div className="modal-card" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <div>
                <span className="badge badge-purple" style={{ marginBottom: 6 }}>{active.enquiry_uid}</span>
                <h2 style={{ fontSize: '1.3rem' }}>{active.subject}</h2>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={() => setActive(null)} aria-label="Close">
                <X size={18} />
              </button>
            </div>

            <div className="grid-2" style={{ gap: 12, marginBottom: 16, fontSize: '0.88rem' }}>
              <div><strong>From:</strong> {active.full_name}</div>
              <div><strong>Email:</strong> {active.email}</div>
              <div><strong>Category:</strong> {active.category}</div>
              <div><strong>Submitted:</strong> {new Date(active.created_at).toLocaleString()}</div>
              {active.linked_user && (
                <div style={{ gridColumn: '1 / -1' }}>
                  <span className="badge badge-blue">Registered User: {active.linked_user.public_id} ({active.linked_user.email})</span>
                </div>
              )}
            </div>

            <div style={{ padding: 14, borderRadius: 12, background: 'var(--bg-input)', border: '1px solid var(--border)', marginBottom: 18, whiteSpace: 'pre-wrap' }}>
              {active.message}
            </div>

            {/* Admin Status, Priority & Private Notes */}
            <div className="grid-2" style={{ gap: 12 }}>
              <div className="form-group">
                <label className="form-label">Status</label>
                <select className="select" value={editStatus} onChange={(e) => setEditStatus(e.target.value)}>
                  {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Priority</label>
                <select className="select" value={editPriority} onChange={(e) => setEditPriority(e.target.value)}>
                  {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Internal Admin Notes (Private — never shown to users)</label>
              <textarea
                className="textarea"
                style={{ minHeight: 74 }}
                placeholder="Add internal notes or triage context..."
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 22 }}>
              <button className="btn btn-primary btn-sm" disabled={saving} onClick={() => handleSaveUpdate()}>
                {saving ? 'Saving...' : 'Save Updates'}
              </button>
              <button className="btn btn-secondary btn-sm" disabled={saving} onClick={() => handleSaveUpdate({ is_reviewed: true })}>
                Mark Reviewed
              </button>
              <button className="btn btn-success btn-sm" disabled={saving} onClick={() => handleSaveUpdate({ status: 'Resolved', is_reviewed: true })}>
                Mark Resolved
              </button>
              <button className="btn btn-secondary btn-sm" disabled={saving} onClick={() => handleSaveUpdate({ status: 'Closed', is_reviewed: true })}>
                Close Enquiry
              </button>
            </div>

            {/* Reply History */}
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 18 }}>
              <h3 className="card-title" style={{ marginBottom: 12 }}>
                <MessageSquareText size={17} /> Reply History ({active.replies.length})
              </h3>
              {active.replies.length === 0 ? (
                <p className="subtle" style={{ marginBottom: 14 }}>No replies yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
                  {active.replies.map((r) => (
                    <div key={r.id} style={{ padding: 12, borderRadius: 10, background: 'var(--bg-input)', border: '1px solid var(--border)', fontSize: '0.88rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                        <strong>{r.admin_name}</strong>
                        <span className={`badge ${r.email_status === 'sent' ? 'badge-green' : r.email_status === 'failed' ? 'badge-red' : 'badge-amber'}`}>
                          Email: {r.email_status.replace('_', ' ')}
                        </span>
                      </div>
                      <div style={{ whiteSpace: 'pre-wrap' }}>{r.reply_message}</div>
                      <div className="subtle" style={{ fontSize: '0.74rem', marginTop: 6 }}>
                        {new Date(r.created_at).toLocaleString()} {r.email_error ? `• ${r.email_error}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={handleReply}>
                <div className="form-group">
                  <label className="form-label">Compose Admin Reply</label>
                  <textarea
                    className="textarea"
                    style={{ minHeight: 84 }}
                    placeholder={`Write your response to ${active.full_name}...`}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    required
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '0.84rem', cursor: 'pointer' }}>
                    <input type="checkbox" checked={sendEmailFlag} onChange={(e) => setSendEmailFlag(e.target.checked)} />
                    Send email via Resend API (HTTPS) ({active.email_configured ? (active.email_sandbox_mode ? `Sandbox: ${active.email_sandbox_recipient || 'account email'} only` : 'Configured') : 'Not configured — saves in database'})
                  </label>
                  <button className="btn btn-primary btn-sm" disabled={replying || !replyText.trim()}>
                    <Send size={14} /> {replying ? 'Sending...' : 'Send Reply'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
