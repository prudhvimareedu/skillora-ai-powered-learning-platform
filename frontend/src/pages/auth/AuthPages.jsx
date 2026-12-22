import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Lock, Mail, Shield, User } from 'lucide-react';
import { Logo } from '../../components/Logo';
import { useApp } from '../../contexts/AppContext';
import { api, getErrorMessage } from '../../services/api';

function AuthShell({ title, subtitle, badge, children, backTo = '/' }) {
  return (
    <div
      className="hero-bg"
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
      }}
    >
      <div style={{ width: '100%', maxWidth: 440 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22 }}>
          <Link to="/">
            <Logo size={36} showTagline />
          </Link>
          <Link to={backTo} className="btn btn-ghost btn-sm">
            <ArrowLeft size={15} /> Back
          </Link>
        </div>
        <div className="glass-card" style={{ padding: 30 }}>
          {badge && (
            <div style={{ marginBottom: 12 }}>
              <span className="badge badge-blue">{badge}</span>
            </div>
          )}
          <h1 style={{ fontSize: '1.55rem', fontWeight: 800, marginBottom: 6 }}>{title}</h1>
          <p className="muted" style={{ fontSize: '0.92rem', marginTop: 0, marginBottom: 22 }}>{subtitle}</p>
          {children}
        </div>
      </div>
    </div>
  );
}

export function RegisterPage() {
  const { setAuthSession, showToast } = useApp();
  const navigate = useNavigate();
  const [form, setForm] = useState({ full_name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.post('/api/auth/register', form);
      setAuthSession(res.data, true);
      showToast('Account created! Your Free plan is active.', 'success');
      navigate('/dashboard');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Create your account"
      subtitle="Start immediately with Skillora's Free plan."
    >
      {error && <div className="alert alert-danger">{error}</div>}
      <form onSubmit={handleSubmit}>
        <div className="form-group">
          <label className="form-label">Full Name</label>
          <div style={{ position: 'relative' }}>
            <User size={16} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--text-muted)' }} />
            <input
              className="input"
              style={{ paddingLeft: 38 }}
              placeholder="e.g. Prudhvi Mareedu"
              required
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            />
          </div>
        </div>
        <div className="form-group">
          <label className="form-label">Email Address</label>
          <div style={{ position: 'relative' }}>
            <Mail size={16} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--text-muted)' }} />
            <input
              className="input"
              style={{ paddingLeft: 38 }}
              type="email"
              placeholder="you@example.com"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
        </div>
        <div className="form-group">
          <label className="form-label">Password (min 6 characters)</label>
          <div style={{ position: 'relative' }}>
            <Lock size={16} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--text-muted)' }} />
            <input
              className="input"
              style={{ paddingLeft: 38 }}
              type="password"
              minLength={6}
              required
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </div>
        </div>
        <button className="btn btn-primary btn-block btn-lg" disabled={loading}>
          {loading ? 'Creating account...' : 'Create Account'}
        </button>
      </form>
      <p className="subtle" style={{ textAlign: 'center', marginTop: 18, marginBottom: 0 }}>
        Already have an account? <Link to="/login" className="gradient-text" style={{ fontWeight: 600 }}>Login</Link>
      </p>
    </AuthShell>
  );
}

export function LoginPage() {
  const { setAuthSession, showToast } = useApp();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '', remember_me: false });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/api/auth/login', form);
      setAuthSession(res.data, form.remember_me);
      showToast(`Welcome back, ${res.data.user.full_name}!`, 'success');
      navigate('/dashboard');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    try {
      const res = await api.get('/api/auth/google/url');
      if (!res.data.configured || !res.data.url) {
        showToast('Google OAuth is not configured on the server yet.', 'warning');
        return;
      }
      window.location.href = res.data.url;
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to access your Skillora learning dashboard."
    >
      {error && <div className="alert alert-danger">{error}</div>}
      <form onSubmit={handleSubmit}>
        <div className="form-group">
          <label className="form-label">Email Address</label>
          <input
            className="input"
            type="email"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
        </div>
        <div className="form-group">
          <label className="form-label">Password</label>
          <input
            className="input"
            type="password"
            required
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, fontSize: '0.88rem' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={form.remember_me}
              onChange={(e) => setForm({ ...form, remember_me: e.target.checked })}
            />
            Remember Me
          </label>
          <Link to="/forgot-password" className="gradient-text" style={{ fontWeight: 600 }}>
            Forgot Password?
          </Link>
        </div>
        <button className="btn btn-primary btn-block btn-lg" disabled={loading}>
          {loading ? 'Signing in...' : 'Login'}
        </button>
      </form>

      <div style={{ textAlign: 'center', margin: '16px 0', color: 'var(--text-muted)', fontSize: '0.82rem' }}>OR</div>
      <button className="btn btn-secondary btn-block" onClick={handleGoogleLogin}>
        Continue with Google
      </button>

      <p className="subtle" style={{ textAlign: 'center', marginTop: 18, marginBottom: 0 }}>
        New to Skillora? <Link to="/register" className="gradient-text" style={{ fontWeight: 600 }}>Create an account</Link>
      </p>
      <p className="subtle" style={{ textAlign: 'center', marginTop: 8, marginBottom: 0, fontSize: '0.78rem' }}>
        <Link to="/admin/login">Administrator Login</Link>
      </p>
    </AuthShell>
  );
}

export function AdminLoginPage() {
  const { setAuthSession, showToast } = useApp();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '', remember_me: false });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/api/auth/admin/login', form);
      setAuthSession(res.data, form.remember_me);
      showToast('Administrator authenticated.', 'success');
      navigate('/admin');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Administrator Sign In"
      subtitle="Protected portal for authorized Skillora platform administrators."
      badge={<><Shield size={12} /> RESTRICTED ACCESS</>}
    >
      {error && <div className="alert alert-danger">{error}</div>}
      <form onSubmit={handleSubmit}>
        <div className="form-group">
          <label className="form-label">Admin Email</label>
          <input
            className="input"
            type="email"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
        </div>
        <div className="form-group">
          <label className="form-label">Password</label>
          <input
            className="input"
            type="password"
            required
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
        </div>
        <button className="btn btn-primary btn-block btn-lg" disabled={loading}>
          {loading ? 'Authenticating...' : 'Sign In to Admin Console'}
        </button>
      </form>
      <p className="subtle" style={{ textAlign: 'center', marginTop: 16, marginBottom: 0 }}>
        Standard user? <Link to="/login" className="gradient-text">User Login</Link>
      </p>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sentMessage, setSentMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/api/auth/forgot-password', { email });
      setSentMessage(res.data.message);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Forgot Password"
      subtitle="Enter your registered email to receive a secure single-use reset link."
      backTo="/login"
    >
      {error && <div className="alert alert-danger">{error}</div>}
      {sentMessage ? (
        <div className="alert alert-success">
          <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
          <span>{sentMessage}</span>
        </div>
      ) : (
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Email Address</label>
            <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <button className="btn btn-primary btn-block" disabled={loading}>
            {loading ? 'Sending...' : 'Send Reset Link'}
          </button>
        </form>
      )}
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [form, setForm] = useState({ new_password: '', confirm_password: '' });
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.new_password !== form.confirm_password) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await api.post('/api/auth/reset-password', { token, ...form });
      setDone(true);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Reset Password" subtitle="Choose a new password for your Skillora account." backTo="/login">
      {error && <div className="alert alert-danger">{error}</div>}
      {done ? (
        <div>
          <div className="alert alert-success">Password reset successfully! You can now log in with your new password.</div>
          <Link to="/login" className="btn btn-primary btn-block">Go to Login</Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">New Password</label>
            <input
              className="input"
              type="password"
              minLength={6}
              required
              value={form.new_password}
              onChange={(e) => setForm({ ...form, new_password: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label className="form-label">Confirm Password</label>
            <input
              className="input"
              type="password"
              minLength={6}
              required
              value={form.confirm_password}
              onChange={(e) => setForm({ ...form, confirm_password: e.target.value })}
            />
          </div>
          <button className="btn btn-primary btn-block" disabled={loading || !token}>
            {loading ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      )}
    </AuthShell>
  );
}

export function GoogleCallbackPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { setAuthSession } = useApp();
  const [error, setError] = useState('');

  useEffect(() => {
    const code = params.get('code');
    const oauthErr = params.get('error');
    if (oauthErr) {
      setError('Google sign-in was cancelled or denied.');
      return;
    }
    if (!code) {
      setError('Missing authorization code from Google.');
      return;
    }
    api
      .post('/api/auth/google/callback', { code, redirect_uri: `${window.location.origin}/auth/google/callback` })
      .then((res) => {
        setAuthSession(res.data, true);
        navigate('/dashboard');
      })
      .catch((err) => setError(getErrorMessage(err)));
  }, [params, navigate, setAuthSession]);

  return (
    <AuthShell title="Google Sign-In" subtitle="Completing authentication..." backTo="/login">
      {error ? (
        <>
          <div className="alert alert-danger">{error}</div>
          <Link to="/login" className="btn btn-secondary btn-block">Return to Login</Link>
        </>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className="spinner" />
          <span className="muted">Verifying your Google account...</span>
        </div>
      )}
    </AuthShell>
  );
}

export function VerifyEmailChangePage() {
  const [params] = useSearchParams();
  const [status, setStatus] = useState({ loading: true, ok: false, message: '' });

  useEffect(() => {
    const token = params.get('token');
    if (!token) {
      setStatus({ loading: false, ok: false, message: 'Missing email verification token.' });
      return;
    }
    api
      .post('/api/profile/verify-email-change', { token })
      .then((res) => setStatus({ loading: false, ok: true, message: res.data.message }))
      .catch((err) => setStatus({ loading: false, ok: false, message: getErrorMessage(err) }));
  }, [params]);

  return (
    <AuthShell title="Email Verification" subtitle="Confirming your new email address" backTo="/dashboard/account">
      {status.loading ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className="spinner" /> <span>Verifying...</span>
        </div>
      ) : (
        <div className={`alert ${status.ok ? 'alert-success' : 'alert-danger'}`}>{status.message}</div>
      )}
      <Link to="/dashboard/account" className="btn btn-primary btn-block">Go to Account</Link>
    </AuthShell>
  );
}
