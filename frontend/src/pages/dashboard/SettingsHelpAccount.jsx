import React, { useEffect, useState } from 'react';
import { Bell, Download, Globe, Moon, Palette, Save, ShieldAlert, Sun, Trash2 } from 'lucide-react';
import { PasswordInput } from '../../components/PasswordInput';
import { useApp } from '../../contexts/AppContext';
import { api, API_BASE_URL, getErrorMessage, tokenStorage } from '../../services/api';

export function SettingsPage() {
  const { settings, updatePreferences, showToast, t } = useApp();
  const [local, setLocal] = useState(settings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLocal(settings);
  }, [settings]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await updatePreferences(local, true);
      showToast(t('saved'), 'success');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">{t('settingsTitle')}</h1>
        <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
          <Save size={16} /> {saving ? 'Saving...' : t('savePreferences')}
        </button>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title"><Palette size={17} /> {t('appearance')}</h3>
          </div>
          <div style={{ display: 'flex', gap: 12 }}>
            <button
              className={`btn btn-block ${local.theme === 'dark' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => {
                setLocal({ ...local, theme: 'dark' });
                updatePreferences({ theme: 'dark' }, true);
              }}
            >
              <Moon size={16} /> {t('darkMode')}
            </button>
            <button
              className={`btn btn-block ${local.theme === 'light' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => {
                setLocal({ ...local, theme: 'light' });
                updatePreferences({ theme: 'light' }, true);
              }}
            >
              <Sun size={16} /> {t('lightMode')}
            </button>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title"><Globe size={17} /> {t('language')}</h3>
          </div>
          <div style={{ display: 'flex', gap: 12 }}>
            <button
              className={`btn btn-block ${local.language === 'en' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => {
                setLocal({ ...local, language: 'en' });
                updatePreferences({ language: 'en' }, true);
              }}
            >
              English
            </button>
            <button
              className={`btn btn-block ${local.language === 'te' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => {
                setLocal({ ...local, language: 'te' });
                updatePreferences({ language: 'te' }, true);
              }}
            >
              తెలుగు (Telugu)
            </button>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title"><Bell size={17} /> {t('notifications')}</h3>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {[
              ['notifications_enabled', t('enableNotifications')],
              ['in_app_notifications', t('inAppNotifications')],
              ['email_notifications', t('emailNotifications')],
            ].map(([key, label]) => (
              <label key={key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}>
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(local[key])}
                  onChange={(e) => setLocal({ ...local, [key]: e.target.checked })}
                />
              </label>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">{t('accessibility')}</h3>
          </div>
          <div className="form-group">
            <label className="form-label">{t('fontSize')}</label>
            <select
              className="select"
              value={local.font_size}
              onChange={(e) => setLocal({ ...local, font_size: e.target.value })}
            >
              <option value="small">Small</option>
              <option value="medium">Medium</option>
              <option value="large">Large</option>
            </select>
          </div>
          <label style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10, cursor: 'pointer' }}>
            <span>{t('highContrast')}</span>
            <input
              type="checkbox"
              checked={Boolean(local.high_contrast)}
              onChange={(e) => setLocal({ ...local, high_contrast: e.target.checked })}
            />
          </label>
          <label style={{ display: 'flex', justifyContent: 'space-between', cursor: 'pointer' }}>
            <span>{t('reducedMotion')}</span>
            <input
              type="checkbox"
              checked={Boolean(local.reduced_motion)}
              onChange={(e) => setLocal({ ...local, reduced_motion: e.target.checked })}
            />
          </label>
        </div>
      </div>
    </div>
  );
}

export function HelpPage() {
  const { user, platformConfig, showToast, t } = useApp();
  const [tab, setTab] = useState('centre');
  const [contact, setContact] = useState({ name: user?.full_name || '', email: user?.email || '', subject: '', message: '', category: 'contact' });
  const [feature, setFeature] = useState({ title: '', category: 'AI Tool', description: '' });
  const [myRequests, setMyRequests] = useState({ feature_requests: [], support_requests: [] });

  const loadRequests = () => {
    api.get('/api/support/my-requests').then((res) => setMyRequests(res.data)).catch(() => {});
  };

  useEffect(() => {
    loadRequests();
  }, []);

  const submitContact = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/api/support/contact', contact);
      showToast(res.data.message, 'success');
      setContact({ ...contact, subject: '', message: '' });
      loadRequests();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const submitFeature = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/api/support/feature-request', feature);
      showToast(res.data.message, 'success');
      setFeature({ title: '', category: 'AI Tool', description: '' });
      loadRequests();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const tabs = [
    ['centre', t('helpCentre')],
    ['request', t('requestTitle')],
    ['contact', t('contactUs')],
    ['privacy', t('privacyStatement')],
    ['terms', t('termsOfUse')],
  ];

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">{t('navHelp')}</h1>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>
        {tabs.map(([id, label]) => (
          <button key={id} className={`btn btn-sm ${tab === id ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'centre' && (
        <div className="grid-2">
          <div className="card">
            <h3 className="card-title" style={{ marginBottom: 8 }}>Getting Started</h3>
            <p className="muted" style={{ margin: 0 }}>
              Every user begins on the Free plan with daily quotas for AI Chat, Text Summarizer, Interview Preparation, and monthly Resume Analysis.
            </p>
          </div>
          <div className="card">
            <h3 className="card-title" style={{ marginBottom: 8 }}>Quotas & Resets</h3>
            <p className="muted" style={{ margin: 0 }}>
              Usage is counted only when an AI operation succeeds. Failed provider calls never deduct from your quota.
            </p>
          </div>
          <div className="card">
            <h3 className="card-title" style={{ marginBottom: 8 }}>Simulated Payments</h3>
            <p className="muted" style={{ margin: 0 }}>
              Skillora uses a simulated payment checkout for demo purposes. No real banking or UPI charges ever occur.
            </p>
          </div>
          <div className="card">
            <h3 className="card-title" style={{ marginBottom: 8 }}>Email Support</h3>
            <p className="muted" style={{ margin: 0 }}>
              Reach us via the Contact Us tab or email {platformConfig.support_email}. Live phone or real-time chat support is not offered.
            </p>
          </div>
        </div>
      )}

      {tab === 'request' && (
        <div className="grid-2">
          <form onSubmit={submitFeature} className="card">
            <h3 className="card-title" style={{ marginBottom: 14 }}>Suggest a Feature or AI Tool</h3>
            <div className="form-group">
              <label className="form-label">Title</label>
              <input className="input" required value={feature.title} onChange={(e) => setFeature({ ...feature, title: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Category</label>
              <select className="select" value={feature.category} onChange={(e) => setFeature({ ...feature, category: e.target.value })}>
                <option>AI Tool</option>
                <option>Dashboard</option>
                <option>Interview Prep</option>
                <option>Content / Learning</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Description</label>
              <textarea className="textarea" required value={feature.description} onChange={(e) => setFeature({ ...feature, description: e.target.value })} />
            </div>
            <button className="btn btn-primary">Submit Request</button>
          </form>

          <div className="card">
            <h3 className="card-title" style={{ marginBottom: 14 }}>My Feature Suggestions</h3>
            {myRequests.feature_requests.length === 0 ? (
              <p className="subtle">No suggestions submitted yet.</p>
            ) : (
              myRequests.feature_requests.map((fr) => (
                <div key={fr.id} style={{ padding: 12, borderRadius: 10, border: '1px solid var(--border)', marginBottom: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <strong>{fr.title}</strong>
                    <span className="badge badge-blue">{fr.status}</span>
                  </div>
                  <div className="subtle">{fr.category} • {new Date(fr.created_at).toLocaleDateString()}</div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'contact' && (
        <form onSubmit={submitContact} className="card" style={{ maxWidth: 640 }}>
          <h3 className="card-title" style={{ marginBottom: 14 }}>Contact / Report a Bug / Feedback</h3>
          <div className="grid-2" style={{ gap: 12 }}>
            <div className="form-group">
              <label className="form-label">Name</label>
              <input className="input" required value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Email</label>
              <input className="input" type="email" required value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Category</label>
            <select className="select" value={contact.category} onChange={(e) => setContact({ ...contact, category: e.target.value })}>
              <option value="contact">General Inquiry</option>
              <option value="bug">Bug Report</option>
              <option value="feedback">Feedback</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Subject</label>
            <input className="input" required value={contact.subject} onChange={(e) => setContact({ ...contact, subject: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="form-label">Message</label>
            <textarea className="textarea" required value={contact.message} onChange={(e) => setContact({ ...contact, message: e.target.value })} />
          </div>
          <button className="btn btn-primary">Send Support Request</button>
        </form>
      )}

      {tab === 'privacy' && (
        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 10 }}>Privacy Statement</h3>
          <p className="muted">
            Your AI chat history, uploaded resumes, text summaries, and interview evaluations are private to your account.
            Administrators only see aggregate platform usage counts and cannot read private user AI content.
          </p>
        </div>
      )}

      {tab === 'terms' && (
        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 10 }}>Terms of Use</h3>
          <p className="muted">
            AI-generated resume scores and interview feedback are advisory tools and do not guarantee employment or ATS selection.
            Subscriptions operate on a simulated payment model for demonstration purposes.
          </p>
        </div>
      )}
    </div>
  );
}

export function AccountPage() {
  const { refreshUser, showToast, t } = useApp();
  const [profile, setProfile] = useState({ full_name: '', email: '', mobile_number: '', job_title: '', bio: '' });
  const [newEmail, setNewEmail] = useState('');
  const [passwords, setPasswords] = useState({ current_password: '', new_password: '', confirm_password: '' });
  const [deleteReason, setDeleteReason] = useState('');

  useEffect(() => {
    api.get('/api/profile').then((res) => {
      setProfile({
        full_name: res.data.full_name || '',
        email: res.data.email || '',
        mobile_number: res.data.mobile_number || '',
        job_title: res.data.job_title || '',
        bio: res.data.bio || '',
      });
    }).catch(() => {});
  }, []);

  const saveProfile = async (e) => {
    e.preventDefault();
    try {
      await api.put('/api/profile', {
        full_name: profile.full_name,
        mobile_number: profile.mobile_number,
        job_title: profile.job_title,
        bio: profile.bio,
      });
      await refreshUser();
      showToast('Profile updated successfully.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const removeMobile = async () => {
    try {
      await api.put('/api/profile', { remove_mobile: true });
      setProfile({ ...profile, mobile_number: '' });
      showToast('Mobile number removed.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const requestEmailChange = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/api/profile/request-email-change', { new_email: newEmail });
      showToast(res.data.message, res.data.email_sent ? 'success' : 'warning');
      setNewEmail('');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/api/profile/change-password', passwords);
      showToast(res.data.message, 'success');
      setPasswords({ current_password: '', new_password: '', confirm_password: '' });
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleDownloadData = async () => {
    try {
      const token = tokenStorage.getAccess();
      const res = await fetch(`${API_BASE_URL}/api/profile/export-data`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: 'include',
      });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'skillora-my-data.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast('Personal data export downloaded.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const submitDeletion = async () => {
    try {
      const res = await api.post('/api/profile/delete-request', { reason: deleteReason });
      showToast(res.data.message, 'info');
      setDeleteReason('');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">{t('accountTitle')}</h1>
        <button className="btn btn-secondary" onClick={handleDownloadData}>
          <Download size={16} /> {t('exportData')}
        </button>
      </div>

      <div className="grid-2" style={{ marginBottom: 20 }}>
        <form onSubmit={saveProfile} className="card">
          <h3 className="card-title" style={{ marginBottom: 14 }}>Profile Details</h3>
          <div className="form-group">
            <label className="form-label">{t('fullName')}</label>
            <input className="input" required value={profile.full_name} onChange={(e) => setProfile({ ...profile, full_name: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="form-label">{t('emailAddress')} (Verified)</label>
            <input className="input" value={profile.email} disabled />
          </div>
          <div className="form-group">
            <label className="form-label">{t('mobileNumber')} (Optional)</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input className="input" placeholder="+91 9876543210" value={profile.mobile_number} onChange={(e) => setProfile({ ...profile, mobile_number: e.target.value })} />
              {profile.mobile_number && (
                <button type="button" className="btn btn-danger btn-sm" onClick={removeMobile}>Remove</button>
              )}
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Role / Study Track</label>
            <input className="input" placeholder="e.g. Final Year CS Student" value={profile.job_title} onChange={(e) => setProfile({ ...profile, job_title: e.target.value })} />
          </div>
          <button className="btn btn-primary">{t('saveChanges')}</button>
        </form>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <form onSubmit={requestEmailChange} className="card">
            <h3 className="card-title" style={{ marginBottom: 10 }}>Change Email Address</h3>
            <p className="subtle" style={{ marginBottom: 12 }}>We send a verification link to your new email before applying the change.</p>
            <div className="form-group">
              <input className="input" type="email" required placeholder="new-email@example.com" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
            </div>
            <button className="btn btn-secondary">Send Verification Link</button>
          </form>

          <form onSubmit={changePassword} className="card">
            <h3 className="card-title" style={{ marginBottom: 12 }}>{t('changePassword')}</h3>
            <div className="form-group">
              <PasswordInput placeholder="Current password" required autoComplete="current-password" value={passwords.current_password} onChange={(e) => setPasswords({ ...passwords, current_password: e.target.value })} />
            </div>
            <div className="form-group">
              <PasswordInput placeholder="New password (min 6 chars)" minLength={6} required autoComplete="new-password" value={passwords.new_password} onChange={(e) => setPasswords({ ...passwords, new_password: e.target.value })} />
            </div>
            <div className="form-group">
              <PasswordInput placeholder="Confirm new password" minLength={6} required autoComplete="new-password" value={passwords.confirm_password} onChange={(e) => setPasswords({ ...passwords, confirm_password: e.target.value })} />
            </div>
            <button className="btn btn-primary">Update Password</button>
          </form>
        </div>
      </div>

      <div className="card" style={{ borderColor: 'rgba(239,68,68,0.35)' }}>
        <div className="card-header">
          <h3 className="card-title" style={{ color: '#f87171' }}>
            <ShieldAlert size={18} /> {t('deleteAccountReq')}
          </h3>
        </div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <input
            className="input"
            style={{ flex: 1, minWidth: 220 }}
            placeholder="Optional reason for requesting deletion"
            value={deleteReason}
            onChange={(e) => setDeleteReason(e.target.value)}
          />
          <button className="btn btn-danger" onClick={submitDeletion}>
            <Trash2 size={16} /> Submit Request
          </button>
        </div>
      </div>
    </div>
  );
}
