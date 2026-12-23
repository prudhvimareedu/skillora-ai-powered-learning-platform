import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Lock, Mail, Moon, Shield, Sun, User } from 'lucide-react';
import { Logo } from '../../components/Logo';
import { AuthBackdrop } from '../../components/AuthBackdrop';
import { PasswordInput } from '../../components/PasswordInput';
import { SkilloraFolioStage } from '../../components/SkilloraFolioStage';
import { useApp } from '../../contexts/AppContext';
import { api, getErrorMessage } from '../../services/api';

function AuthShell({ title, subtitle, badge, children, backTo = '/' }) {
  const { settings, updatePreferences } = useApp();
  const isDark = settings.theme === 'dark';

  return (
    <div className="auth-split">
      {/* Left Animated Skillora Brand Identity Panel with Architectural Backdrop */}
      <div className="auth-brand-pane">
        <AuthBackdrop />
        <div className="auth-brand-topbar">
          <Link to="/" aria-label="Skillora Home" style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
            <Logo size={32} showText={false} showTagline={false} />
            <span className="auth-brand-eyebrow">Official Portal</span>
          </Link>
          <span className="badge badge-slate">AI Learning Platform</span>
        </div>
        <div className="auth-brand-center">
          <SkilloraFolioStage variant="auth" />
        </div>
        <div className="auth-brand-mobile-compact">
          <SkilloraFolioStage variant="auth" compact />
        </div>
        <div className="auth-brand-footer subtle">
          SKILLORA · Learn. Improve. Achieve.
        </div>
      </div>

      {/* Right Clean Authentication Form Panel */}
      <div className="auth-form-pane">
        <div className="auth-form-deco" aria-hidden="true" />
        <header className="auth-form-topbar" aria-label="Authentication page controls">
          <Link
            to={backTo}
            className="auth-icon-btn"
            aria-label="Go back"
            title="Go back"
          >
            <ArrowLeft size={18} />
          </Link>
          <button
            type="button"
            className="auth-icon-btn"
            onClick={() => updatePreferences({ theme: isDark ? 'light' : 'dark' }, false)}
            aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {isDark ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </header>

        <div className="auth-form-center">
          <div className="auth-form-card anim-slide-up">
            {badge && (
              <div style={{ marginBottom: 12 }}>
                <span className="badge badge-blue">{badge}</span>
              </div>
            )}
            <h1 style={{ fontSize: '1.65rem', fontWeight: 800, marginBottom: 6 }}>{title}</h1>
            <p className="muted" style={{ fontSize: '0.93rem', marginTop: 0, marginBottom: 22 }}>{subtitle}</p>
            {children}
          </div>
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
            <User size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }} />
            <input
              className="input"
              style={{ paddingLeft: 38 }}
              placeholder="Enter your full name"
              required
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            />
          </div>
        </div>
        <div className="form-group">
          <label className="form-label">Email Address</label>
          <div style={{ position: 'relative' }}>
            <Mail size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }} />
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
          <PasswordInput
            leftIcon={<Lock size={16} />}
            placeholder="Create a password"
            minLength={6}
            required
            autoComplete="new-password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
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

/**
 * Single Unified Entry Point for BOTH User and Administrator sign-in.
 */
export function LoginPage() {
  const { setAuthSession, showToast } = useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialRole = searchParams.get('role') === 'admin' ? 'admin' : 'user';

  const [role, setRole] = useState(initialRole);
  const [form, setForm] = useState({ email: '', password: '', remember_me: false });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const paramRole = searchParams.get('role') === 'admin' ? 'admin' : 'user';
    setRole(paramRole);
    setError('');
  }, [searchParams]);

  const switchRole = (nextRole) => {
    setRole(nextRole);
    setError('');
    setSearchParams(nextRole === 'admin' ? { role: 'admin' } : {});
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = role === 'admin' ? '/api/auth/admin/login' : '/api/auth/login';
      const res = await api.post(endpoint, form);
      setAuthSession(res.data, form.remember_me);
      if (role === 'admin') {
        showToast('Administrator authenticated.', 'success');
        navigate('/admin');
      } else {
        showToast(`Welcome back, ${res.data.user.full_name || 'User'}!`, 'success');
        navigate('/dashboard');
      }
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
        showToast(res.data.message || 'Google OAuth is not configured on the server yet.', 'warning');
        return;
      }
      if (res.data.state) {
        sessionStorage.setItem('skillora_oauth_state', res.data.state);
      }
      window.location.href = res.data.url;
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const isAdmin = role === 'admin';

  return (
    <AuthShell
      title={isAdmin ? 'Administrator Sign In' : 'Welcome back'}
      subtitle={
        isAdmin
          ? 'Sign in with your authorized Skillora administrator account.'
          : 'Sign in to access your Skillora learning dashboard.'
      }
      badge={isAdmin ? <><Shield size={12} /> RESTRICTED ADMIN ACCESS</> : null}
    >
      {/* Unified Role Selector */}
      <div className="role-tabs" role="tablist" aria-label="Select login type">
        <button
          type="button"
          role="tab"
          aria-selected={!isAdmin}
          className={`role-tab ${!isAdmin ? 'active' : ''}`}
          onClick={() => switchRole('user')}
        >
          <User size={16} /> Continue as User
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={isAdmin}
          className={`role-tab ${isAdmin ? 'active' : ''}`}
          onClick={() => switchRole('admin')}
        >
          <Shield size={16} /> Continue as Admin
        </button>
      </div>

      {error && <div className="alert alert-danger">{error}</div>}

      <form onSubmit={handleSubmit}>
        <div className="form-group">
          <label className="form-label">{isAdmin ? 'Admin Email' : 'Email Address'}</label>
          <div style={{ position: 'relative' }}>
            <Mail size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }} />
            <input
              className="input"
              style={{ paddingLeft: 38 }}
              type="email"
              placeholder={isAdmin ? 'admin@example.com' : 'you@example.com'}
              required
              autoComplete="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
        </div>
        <div className="form-group">
          <label className="form-label">Password</label>
          <PasswordInput
            leftIcon={<Lock size={16} />}
            placeholder="Enter your password"
            required
            autoComplete="current-password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, fontSize: '0.88rem', gap: 10, flexWrap: 'wrap' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={form.remember_me}
              onChange={(e) => setForm({ ...form, remember_me: e.target.checked })}
            />
            Remember Me
          </label>
          {!isAdmin && (
            <Link to="/forgot-password" className="gradient-text" style={{ fontWeight: 600 }}>
              Forgot Password?
            </Link>
          )}
        </div>

        <button className="btn btn-primary btn-block btn-lg" disabled={loading}>
          {loading
            ? isAdmin
              ? 'Authenticating...'
              : 'Signing in...'
            : isAdmin
            ? 'Sign In to Admin Console'
            : 'Login'}
        </button>
      </form>

      {!isAdmin && (
        <>
          <div style={{ textAlign: 'center', margin: '16px 0', color: 'var(--text-muted)', fontSize: '0.82rem' }}>OR</div>
          <button type="button" className="btn btn-secondary btn-block" onClick={handleGoogleLogin}>
            Continue with Google
          </button>
          <p className="subtle" style={{ textAlign: 'center', marginTop: 18, marginBottom: 0 }}>
            New to Skillora? <Link to="/register" className="gradient-text" style={{ fontWeight: 600 }}>Create an account</Link>
          </p>
        </>
      )}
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
      const res = await api.post('/api/auth/forgot-password', { email: email.trim() });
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
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="alert alert-success" style={{ marginBottom: 0 }}>
            <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
            <span>{sentMessage}</span>
          </div>
          <p className="subtle" style={{ margin: 0, fontSize: '0.86rem' }}>
            Open the link from your email on any mobile phone or laptop (check your Spam folder if it does not arrive within a minute).
          </p>
          <Link to="/login" className="btn btn-secondary btn-block">Back to Login</Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Email Address</label>
            <div style={{ position: 'relative' }}>
              <Mail size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }} />
              <input
                className="input"
                style={{ paddingLeft: 38 }}
                type="email"
                placeholder="you@example.com"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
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
  const token = (params.get('token') || '').trim();
  const [form, setForm] = useState({ new_password: '', confirm_password: '' });
  const [tokenState, setTokenState] = useState({ checking: Boolean(token), valid: false, message: '' });
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    if (!token) {
      setTokenState({
        checking: false,
        valid: false,
        message: 'This password reset link is missing or incomplete. Please request a new reset link.',
      });
      return () => { active = false; };
    }
    setTokenState({ checking: true, valid: false, message: '' });
    api
      .get('/api/auth/reset-password/validate', { params: { token } })
      .then((res) => {
        if (!active) return;
        setTokenState({
          checking: false,
          valid: Boolean(res.data?.valid),
          message: res.data?.message || 'This password reset link is invalid, expired, or has already been used.',
        });
      })
      .catch((err) => {
        if (!active) return;
        setTokenState({
          checking: false,
          valid: false,
          message: getErrorMessage(err, 'Could not verify your reset link. Please try again or request a new one.'),
        });
      });
    return () => { active = false; };
  }, [token]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.new_password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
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
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="alert alert-success" style={{ marginBottom: 0 }}>
            <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
            <span>Password reset successfully! You can now log in with your new password.</span>
          </div>
          <Link to="/login" className="btn btn-primary btn-block">Go to Login</Link>
        </div>
      ) : tokenState.checking ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0' }}>
          <div className="spinner" />
          <span className="muted">Verifying your password reset link...</span>
        </div>
      ) : !tokenState.valid ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="alert alert-danger" style={{ marginBottom: 0 }}>
            <span>{tokenState.message}</span>
          </div>
          <Link to="/forgot-password" className="btn btn-primary btn-block">Request a New Reset Link</Link>
          <Link to="/login" className="btn btn-secondary btn-block">Back to Login</Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">New Password</label>
            <PasswordInput
              leftIcon={<Lock size={16} />}
              placeholder="New password (min 6 characters)"
              minLength={6}
              required
              autoComplete="new-password"
              value={form.new_password}
              onChange={(e) => setForm({ ...form, new_password: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label className="form-label">Confirm Password</label>
            <PasswordInput
              leftIcon={<Lock size={16} />}
              placeholder="Confirm new password"
              minLength={6}
              required
              autoComplete="new-password"
              value={form.confirm_password}
              onChange={(e) => setForm({ ...form, confirm_password: e.target.value })}
            />
          </div>
          <button className="btn btn-primary btn-block" disabled={loading}>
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
  const exchangedRef = useRef(false);

  useEffect(() => {
    if (exchangedRef.current) return;
    const code = params.get('code');
    const oauthErr = params.get('error');
    const returnedState = params.get('state');
    const expectedState = sessionStorage.getItem('skillora_oauth_state');

    if (oauthErr) {
      sessionStorage.removeItem('skillora_oauth_state');
      setError('Google sign-in was cancelled or denied.');
      return;
    }
    if (!code) {
      setError('Missing authorization code from Google.');
      return;
    }
    if (expectedState && returnedState && expectedState !== returnedState) {
      sessionStorage.removeItem('skillora_oauth_state');
      setError('Google sign-in security check failed (state mismatch). Please try again.');
      return;
    }
    exchangedRef.current = true;
    sessionStorage.removeItem('skillora_oauth_state');

    api
      .post('/api/auth/google/callback', { code, redirect_uri: `${window.location.origin}/auth/google/callback` })
      .then((res) => {
        setAuthSession(res.data, true);
        navigate('/dashboard', { replace: true });
      })
      .catch((err) => {
        exchangedRef.current = false;
        setError(getErrorMessage(err));
      });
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
