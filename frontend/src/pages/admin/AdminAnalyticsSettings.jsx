import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CheckCircle2, ShieldAlert, XCircle } from 'lucide-react';
import { PasswordInput } from '../../components/PasswordInput';
import { useApp } from '../../contexts/AppContext';
import { api, getErrorMessage } from '../../services/api';

export function AdminAnalyticsPage() {
  const { showToast } = useApp();
  const [range, setRange] = useState('30d');
  const [data, setData] = useState(null);

  useEffect(() => {
    api
      .get('/api/admin/analytics', { params: { range } })
      .then((res) => setData(res.data))
      .catch((err) => showToast(getErrorMessage(err), 'error'));
  }, [range, showToast]);

  if (!data) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }} aria-busy="true">
        <div className="skeleton skeleton-title" />
        <div className="grid-2">
          <div className="skeleton skeleton-panel" />
          <div className="skeleton skeleton-panel" />
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Analytics</h1>
          <p className="muted" style={{ marginTop: 6, marginBottom: 0 }}>
            Real database insights ({data.range.start} → {data.range.end})
          </p>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {[['today', 'Today'], ['7d', '7 Days'], ['30d', '30 Days'], ['90d', '90 Days']].map(([k, label]) => (
            <button key={k} className={`btn btn-sm ${range === k ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setRange(k)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid-2" style={{ marginBottom: 20 }}>
        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 10 }}>User Analytics</h3>
          <div style={{ display: 'flex', gap: 18, marginBottom: 12, fontSize: '0.9rem' }}>
            <span>Total: <strong>{data.users.total}</strong></span>
            <span>New: <strong>{data.users.new_in_range}</strong></span>
            <span>Active: <strong>{data.users.active}</strong></span>
            <span>Retention: <strong>{data.users.retention_rate}%</strong></span>
          </div>
          <div style={{ width: '100%', height: 220 }}>
            <ResponsiveContainer>
              <LineChart data={data.users.growth_series}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis dataKey="label" stroke="var(--chart-tick)" fontSize={11} />
                <YAxis stroke="var(--chart-tick)" fontSize={11} allowDecimals={false} />
                <Tooltip contentStyle={{ background: 'var(--bg-card-solid)', border: '1px solid var(--border)', borderRadius: 10 }} />
                <Line type="monotone" dataKey="new_users" name="New Users" stroke="#1e4d6b" strokeWidth={2.5} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 10 }}>AI Usage Analytics</h3>
          <div style={{ display: 'flex', gap: 18, marginBottom: 12, fontSize: '0.9rem' }}>
            <span>Total Requests: <strong>{data.ai_usage.total_requests}</strong></span>
            <span>Top Tool: <strong>{data.ai_usage.most_popular_tool}</strong></span>
          </div>
          <div style={{ width: '100%', height: 220 }}>
            <ResponsiveContainer>
              <BarChart data={data.ai_usage.by_tool}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis dataKey="name" stroke="var(--chart-tick)" fontSize={11} />
                <YAxis stroke="var(--chart-tick)" fontSize={11} allowDecimals={false} />
                <Tooltip contentStyle={{ background: 'var(--bg-card-solid)', border: '1px solid var(--border)', borderRadius: 10 }} />
                <Bar dataKey="count" fill="#1f6f68" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 10 }}>Subscription Analytics</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: '0.92rem' }}>
            <div>Free Users: <strong>{data.subscriptions.free_users}</strong></div>
            <div>Paid Users: <strong>{data.subscriptions.paid_users}</strong></div>
            <div>Most Popular: <strong>{data.subscriptions.most_popular_plan}</strong></div>
            <div>Upgrades: <strong>{data.subscriptions.upgrades}</strong></div>
            <div>Expiries / Cancels: <strong>{data.subscriptions.cancellations_or_expiries}</strong></div>
          </div>
        </div>

        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 10 }}>Revenue Analytics (Simulated)</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: '0.92rem' }}>
            <div>Simulated Total: <strong>₹{Number(data.revenue.total_simulated_revenue).toFixed(2)}</strong></div>
            <div>Successful: <strong>{data.revenue.successful_payments}</strong></div>
            <div>Failed / Cancelled: <strong>{data.revenue.failed_or_cancelled_payments}</strong></div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AdminSettingsPage() {
  const { showToast, refreshPlatformConfig, logout } = useApp();
  const [platform, setPlatform] = useState(null);
  const [profile, setProfile] = useState({ full_name: '', email: '' });
  const [pw, setPw] = useState({ current_password: '', new_password: '' });
  const [health, setHealth] = useState(null);
  const [logs, setLogs] = useState([]);
  const [testingKey, setTestingKey] = useState('');
  const [testResults, setTestResults] = useState({});

  const load = async () => {
    try {
      const [sRes, hRes, lRes] = await Promise.all([
        api.get('/api/admin/settings'),
        api.get('/api/admin/settings/system-health'),
        api.get('/api/admin/settings/audit-logs'),
      ]);
      setPlatform(sRes.data.platform);
      setProfile({ full_name: sRes.data.profile.full_name, email: sRes.data.profile.email });
      setHealth(hRes.data);
      setLogs(lRes.data.logs || []);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const savePlatform = async (e) => {
    e.preventDefault();
    try {
      await api.put('/api/admin/settings', platform);
      await refreshPlatformConfig();
      showToast('Platform settings saved.', 'success');
      load();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const saveProfile = async (e) => {
    e.preventDefault();
    try {
      await api.put('/api/admin/settings/profile', profile);
      showToast('Admin profile updated.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    try {
      await api.post('/api/admin/settings/change-password', pw);
      showToast('Admin password updated.', 'success');
      setPw({ current_password: '', new_password: '' });
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const logoutAll = async () => {
    await api.post('/api/auth/logout-all');
    await logout();
  };

  const runIntegrationTest = async (key, path) => {
    setTestingKey(key);
    try {
      const res = await api.post(path);
      setTestResults((prev) => ({ ...prev, [key]: res.data }));
      showToast(res.data.message, res.data.ok ? 'success' : 'warning');
    } catch (err) {
      const msg = getErrorMessage(err);
      setTestResults((prev) => ({ ...prev, [key]: { ok: false, message: msg } }));
      showToast(msg, 'error');
    } finally {
      setTestingKey('');
    }
  };

  if (!platform) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }} aria-busy="true">
        <div className="skeleton skeleton-title" />
        <div className="grid-2">
          <div className="skeleton skeleton-panel" />
          <div className="skeleton skeleton-panel" />
        </div>
      </div>
    );
  }

  const statusBadge = (ok, yesText = 'Connected', noText = 'Not Configured') => (
    <span className={`badge ${ok ? 'badge-green' : 'badge-amber'}`}>
      {ok ? <CheckCircle2 size={12} /> : <XCircle size={12} />} {ok ? yesText : noText}
    </span>
  );

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Admin Settings</h1>
        <button className="btn btn-danger btn-sm" onClick={logoutAll}>
          <ShieldAlert size={15} /> Logout All Devices
        </button>
      </div>

      <div className="grid-2" style={{ marginBottom: 20 }}>
        <form onSubmit={savePlatform} className="card">
          <h3 className="card-title" style={{ marginBottom: 14 }}>Platform Settings</h3>
          <div className="form-group">
            <label className="form-label">Website Name</label>
            <input className="input" value={platform.site_name} onChange={(e) => setPlatform({ ...platform, site_name: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="form-label">Tagline</label>
            <input className="input" value={platform.tagline} onChange={(e) => setPlatform({ ...platform, tagline: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="form-label">Support Email</label>
            <input className="input" type="email" value={platform.support_email} onChange={(e) => setPlatform({ ...platform, support_email: e.target.value })} />
          </div>
          <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, cursor: 'pointer' }}>
            <strong>Maintenance Mode</strong>
            <input type="checkbox" checked={Boolean(platform.maintenance_mode)} onChange={(e) => setPlatform({ ...platform, maintenance_mode: e.target.checked })} />
          </label>
          <div className="form-group">
            <label className="form-label">Maintenance Message</label>
            <textarea className="textarea" style={{ minHeight: 70 }} value={platform.maintenance_message} onChange={(e) => setPlatform({ ...platform, maintenance_message: e.target.value })} />
          </div>
          <button className="btn btn-primary">Save Platform Settings</button>
        </form>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {health && (
            <div className="card">
              <h3 className="card-title" style={{ marginBottom: 12 }}>System Information</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: '0.9rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Backend Status</span>{statusBadge(health.backend_status === 'healthy', 'Healthy', 'Issue')}</div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Database ({health.database_engine})</span>{statusBadge(health.database_status === 'connected')}</div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span>Gemini API ({health.gemini_model})</span>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    {statusBadge(health.gemini_api_configured, 'Configured')}
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={testingKey === 'gemini'}
                      onClick={() => runIntegrationTest('gemini', '/api/admin/settings/test-gemini')}
                    >
                      {testingKey === 'gemini' ? 'Testing...' : 'Test'}
                    </button>
                  </div>
                </div>
                {testResults.gemini && (
                  <div className="subtle" style={{ fontSize: '0.78rem', color: testResults.gemini.ok ? '#34d399' : '#fbbf24' }}>
                    {testResults.gemini.message}
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 6, borderTop: '1px solid var(--border)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span><strong>Email Delivery</strong></span>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                      {statusBadge(health.resend_configured ?? health.email_configured, 'Configured')}
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={Boolean(testingKey)}
                        onClick={() => runIntegrationTest('email', '/api/admin/settings/test-email')}
                      >
                        {testingKey === 'email' ? 'Checking...' : 'Check'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={Boolean(testingKey)}
                        onClick={() => runIntegrationTest('send-test-email', '/api/admin/settings/send-test-email')}
                      >
                        {testingKey === 'send-test-email' ? 'Sending...' : 'Send Test Email'}
                      </button>
                    </div>
                  </div>
                  <div className="subtle" style={{ fontSize: '0.8rem', display: 'grid', gap: 3 }}>
                    <div>Provider: <strong>Resend API</strong></div>
                    <div>Delivery Transport: <strong>{health.email_transport || 'HTTPS (port 443)'}</strong></div>
                    <div>API Key: <strong>{health.resend_configured ?? health.email_configured ? 'Configured' : 'Not Configured'}</strong></div>
                    <div>Sender: <code>{health.email_sender || health.email_from || 'onboarding@resend.dev'}</code></div>
                    <div>Test Recipient: <code>{health.email_sandbox_recipient || 'prudhvimareedu89@gmail.com'}</code></div>
                  </div>
                  {health.email_sandbox_mode && (
                    <div className="alert alert-warning" style={{ fontSize: '0.78rem', margin: '2px 0 0', flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                      <span>
                        <strong>Sandbox mode:</strong> Delivery is currently restricted to your verified Resend account email (<code>{health.email_sandbox_recipient || 'prudhvimareedu89@gmail.com'}</code>).
                      </span>
                      <span>Verify a custom sending domain in Resend to enable delivery to other recipients.</span>
                    </div>
                  )}
                  {testResults.email && (
                    <div
                      className={`alert ${testResults.email.ok ? 'alert-success' : 'alert-warning'}`}
                      style={{ fontSize: '0.78rem', margin: '2px 0 0', padding: '8px 10px' }}
                    >
                      <span>{testResults.email.message}</span>
                    </div>
                  )}
                  {testResults['send-test-email'] && (
                    <div
                      className={`alert ${testResults['send-test-email'].ok ? 'alert-success' : testResults['send-test-email'].status_code === 403 ? 'alert-warning' : 'alert-danger'}`}
                      style={{ fontSize: '0.78rem', margin: '2px 0 0', padding: '8px 10px' }}
                    >
                      <span>{testResults['send-test-email'].message}</span>
                    </div>
                  )}
                  {health.email_missing?.length > 0 && (
                    <div className="alert alert-warning" style={{ fontSize: '0.78rem', margin: '2px 0 0', flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                      <span>Missing server env var: <code>{health.email_missing.join(', ')}</code></span>
                      <span>Set <code>RESEND_API_KEY</code> in Render environment variables and redeploy.</span>
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span>Google OAuth</span>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    {statusBadge(health.google_oauth_configured, 'Configured')}
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={testingKey === 'oauth'}
                      onClick={() => runIntegrationTest('oauth', '/api/admin/settings/test-google-oauth')}
                    >
                      {testingKey === 'oauth' ? 'Checking...' : 'Check'}
                    </button>
                  </div>
                </div>
                {testResults.oauth && (
                  <div className="subtle" style={{ fontSize: '0.78rem', color: testResults.oauth.ok ? '#34d399' : '#fbbf24' }}>
                    {testResults.oauth.message}
                  </div>
                )}
                {!health.google_oauth_configured && (health.google_oauth_missing?.length > 0 || health.expected_google_redirect_uri) && (
                  <div className="alert alert-warning" style={{ fontSize: '0.78rem', margin: '4px 0 0', flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                    {health.google_oauth_missing?.length > 0 && (
                      <span>Missing server env vars: <code>{health.google_oauth_missing.join(', ')}</code></span>
                    )}
                    {health.expected_google_redirect_uri && (
                      <span>Authorized Redirect URI: <code style={{ wordBreak: 'break-all' }}>{health.expected_google_redirect_uri}</code></span>
                    )}
                  </div>
                )}
                {health.google_oauth_redirect_warning && (
                  <div className="alert alert-warning" style={{ fontSize: '0.78rem', margin: '4px 0 0' }}>
                    <span>{health.google_oauth_redirect_warning}</span>
                  </div>
                )}

                <div className="subtle" style={{ fontSize: '0.76rem', paddingTop: 6, borderTop: '1px solid var(--border)' }}>
                  Set keys in server environment variables (Render dashboard in production, or <code>backend/.env</code> locally) and restart the backend to activate.
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>App Version</span><strong>v{health.app_version}</strong></div>
              </div>
            </div>
          )}

          <form onSubmit={saveProfile} className="card">
            <h3 className="card-title" style={{ marginBottom: 12 }}>Admin Profile</h3>
            <div className="form-group">
              <input className="input" value={profile.full_name} onChange={(e) => setProfile({ ...profile, full_name: e.target.value })} placeholder="Admin Name" required />
            </div>
            <div className="form-group">
              <input className="input" type="email" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} placeholder="Admin Email" required />
            </div>
            <button className="btn btn-secondary">Update Profile</button>
          </form>

          <form onSubmit={changePassword} className="card">
            <h3 className="card-title" style={{ marginBottom: 12 }}>Change Admin Password</h3>
            <div className="form-group">
              <PasswordInput placeholder="Current password" required autoComplete="current-password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} />
            </div>
            <div className="form-group">
              <PasswordInput placeholder="New password" minLength={6} required autoComplete="new-password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} />
            </div>
            <button className="btn btn-primary">Update Password</button>
          </form>
        </div>
      </div>

      <div className="card">
        <h3 className="card-title" style={{ marginBottom: 12 }}>Audit Logs</h3>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Action</th><th>Target</th><th>IP</th><th>Time</th></tr></thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td><strong>{l.action}</strong></td>
                  <td>{l.target_type} #{l.target_id}</td>
                  <td>{l.ip_address || '—'}</td>
                  <td>{new Date(l.created_at).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
