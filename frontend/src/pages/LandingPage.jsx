import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BrainCircuit,
  Check,
  ChevronDown,
  FileSearch,
  FileText,
  Globe,
  Menu,
  MessageSquareCode,
  Moon,
  Shield,
  ShieldCheck,
  Sparkles,
  Sun,
  TrendingUp,
  User,
  X,
  Zap,
} from 'lucide-react';
import { Logo } from '../components/Logo';
import { useApp } from '../contexts/AppContext';
import { api, getErrorMessage } from '../services/api';

const FAQS = [
  {
    q: 'Is my Skillora account free to start?',
    a: 'Yes! Every new account automatically receives the Free plan with daily AI Chat, Text Summarizer, Interview Preparation, and monthly Resume Analyzer limits.',
  },
  {
    q: 'Are the AI tools powered by a real AI model?',
    a: 'Yes. All four tools — AI Chat Assistant, Resume Analyzer, Text Summarizer, and Interview Preparation — are powered by Google Gemini on the backend with real-time streaming and structured evaluations.',
  },
  {
    q: 'How do subscription payments work?',
    a: 'Skillora includes a realistic simulated payment system (UPI, Card, and Net Banking). No real money is charged, and paid plans stay active for 30 days before automatically returning to Free while preserving your history.',
  },
  {
    q: 'Can administrators read my private AI chats or resumes?',
    a: 'No. Administrator APIs strictly hide your private chat conversations, uploaded resumes, summaries, and interview answers. Admins only view aggregate usage counts.',
  },
  {
    q: 'Can I switch between light and dark themes or languages?',
    a: 'Yes! Skillora opens in crisp Light Mode by default and supports Dark Mode plus English and Telugu interfaces, saved persistently to your account settings.',
  },
];

export function LandingPage() {
  const { user, settings, updatePreferences, platformConfig, showToast, t } = useApp();
  const [plans, setPlans] = useState([]);
  const [openFaq, setOpenFaq] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [contact, setContact] = useState({ name: '', email: '', subject: '', message: '' });
  const [sending, setSending] = useState(false);

  useEffect(() => {
    api.get('/api/subscriptions/plans').then((res) => setPlans(res.data.plans || [])).catch(() => {});
  }, []);

  const closeMobile = () => setMobileMenuOpen(false);

  const handleContact = async (e) => {
    e.preventDefault();
    setSending(true);
    try {
      const res = await api.post('/api/support/contact', { ...contact, category: 'contact' });
      showToast(res.data.message, 'success');
      setContact({ name: '', email: '', subject: '', message: '' });
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSending(false);
    }
  };

  const tools = [
    { icon: MessageSquareCode, title: t('toolChatTitle'), desc: t('toolChatDesc'), color: '#7c3aed' },
    { icon: FileSearch, title: t('toolResumeTitle'), desc: t('toolResumeDesc'), color: '#2563eb' },
    { icon: FileText, title: t('toolSummarizerTitle'), desc: t('toolSummarizerDesc'), color: '#0891b2' },
    { icon: BrainCircuit, title: t('toolInterviewTitle'), desc: t('toolInterviewDesc'), color: '#059669' },
  ];

  const features = [
    { icon: Sparkles, title: 'Real Gemini Intelligence', desc: 'Streaming responses, multimodal file & image support, and structured JSON reports.' },
    { icon: ShieldCheck, title: 'Privacy-First Architecture', desc: 'Private chats, resumes, and interview transcripts are strictly locked to your account.' },
    { icon: TrendingUp, title: 'Actionable Analytics', desc: 'Track active learning time, daily streaks, tool usage, and remaining plan quotas.' },
    { icon: Globe, title: 'Light/Dark & Bilingual', desc: 'Light theme by default, optional dark mode, plus seamless English and Telugu UI.' },
  ];

  const isDark = settings.theme === 'dark';

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {/* Top Navbar */}
      <header className="landing-header">
        <div
          className="container"
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 72, gap: 16 }}
        >
          <Link to="/" onClick={closeMobile}>
            <Logo size={36} showTagline />
          </Link>

          <nav className="landing-nav-desktop" aria-label="Primary">
            <a href="#features">Features</a>
            <a href="#tools">AI Tools</a>
            <a href="#pricing">Pricing</a>
            <a href="#about">About</a>
            <a href="#faq">FAQ</a>
            <a href="#contact">Contact</a>
          </nav>

          <div className="landing-actions-desktop">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => updatePreferences({ language: settings.language === 'en' ? 'te' : 'en' }, false)}
            >
              {settings.language === 'en' ? 'తెలుగు' : 'EN'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => updatePreferences({ theme: isDark ? 'light' : 'dark' }, false)}
              aria-label="Toggle theme"
              title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {isDark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            {user ? (
              <Link to={user.role === 'admin' ? '/admin' : '/dashboard'} className="btn btn-primary btn-sm">
                Dashboard <ArrowRight size={15} />
              </Link>
            ) : (
              <>
                <Link to="/login" className="btn btn-secondary btn-sm">
                  {t('login')}
                </Link>
                <Link to="/register" className="btn btn-primary btn-sm">
                  {t('getStarted')}
                </Link>
              </>
            )}
          </div>

          <div className="landing-mobile-controls">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => updatePreferences({ theme: isDark ? 'light' : 'dark' }, false)}
              aria-label="Toggle theme"
            >
              {isDark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setMobileMenuOpen((o) => !o)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X size={19} /> : <Menu size={19} />}
            </button>
          </div>
        </div>

        {/* Responsive Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="landing-mobile-drawer">
            <a href="#features" className="landing-mobile-link" onClick={closeMobile}>Features</a>
            <a href="#tools" className="landing-mobile-link" onClick={closeMobile}>AI Tools</a>
            <a href="#pricing" className="landing-mobile-link" onClick={closeMobile}>Pricing</a>
            <a href="#about" className="landing-mobile-link" onClick={closeMobile}>About</a>
            <a href="#faq" className="landing-mobile-link" onClick={closeMobile}>FAQ</a>
            <a href="#contact" className="landing-mobile-link" onClick={closeMobile}>Contact</a>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ justifyContent: 'flex-start' }}
              onClick={() => {
                updatePreferences({ language: settings.language === 'en' ? 'te' : 'en' }, false);
                closeMobile();
              }}
            >
              <Globe size={15} /> {settings.language === 'en' ? 'Switch to తెలుగు' : 'Switch to English'}
            </button>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
              {user ? (
                <Link to={user.role === 'admin' ? '/admin' : '/dashboard'} className="btn btn-primary btn-block" onClick={closeMobile}>
                  Go to Dashboard <ArrowRight size={15} />
                </Link>
              ) : (
                <>
                  <Link to="/login" className="btn btn-primary btn-block" onClick={closeMobile}>
                    <User size={16} /> Continue as User
                  </Link>
                  <Link to="/login?role=admin" className="btn btn-secondary btn-block" onClick={closeMobile}>
                    <Shield size={16} /> Continue as Admin
                  </Link>
                  <Link to="/register" className="btn btn-ghost btn-block" onClick={closeMobile}>
                    Create Free Account
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      {/* A. Hero Section (Unified Entry Experience) */}
      <section className="hero-bg" style={{ padding: '78px 0 84px' }}>
        <div className="container">
          <div className="grid-2" style={{ alignItems: 'center', gap: 48 }}>
            <div className="anim-slide-up">
              <div className="badge badge-purple" style={{ marginBottom: 18, padding: '6px 14px', fontSize: '0.8rem' }}>
                <Zap size={13} /> {t('tagline')}
              </div>
              <h1
                style={{
                  fontSize: 'clamp(2.25rem, 4.8vw, 3.65rem)',
                  fontWeight: 800,
                  marginBottom: 20,
                  letterSpacing: '-0.03em',
                }}
              >
                <span className="gradient-text">{t('heroHeading')}</span>
              </h1>
              <p className="muted" style={{ fontSize: '1.08rem', maxWidth: 560, marginBottom: 28, lineHeight: 1.68 }}>
                {t('heroSubtitle')}
              </p>

              {/* Unified Common Entry Options: User vs Admin */}
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
                <Link to="/login" className="btn btn-primary btn-lg">
                  <User size={18} /> Continue as User
                </Link>
                <Link to="/login?role=admin" className="btn btn-secondary btn-lg">
                  <Shield size={18} /> Continue as Admin
                </Link>
              </div>
              <div style={{ marginBottom: 28 }}>
                <Link to="/register" className="gradient-text" style={{ fontWeight: 600, fontSize: '0.94rem', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  New to Skillora? Create a free account <ArrowRight size={15} />
                </Link>
              </div>

              <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontSize: '1.3rem', fontWeight: 800 }}>4 AI Tools</div>
                  <div className="subtle">Chat, Resume, Summary, Interview</div>
                </div>
                <div>
                  <div style={{ fontSize: '1.3rem', fontWeight: 800 }}>Free Start</div>
                  <div className="subtle">Instant activation on signup</div>
                </div>
                <div>
                  <div style={{ fontSize: '1.3rem', fontWeight: 800 }}>EN / తెలుగు</div>
                  <div className="subtle">Bilingual & Dual Theme</div>
                </div>
              </div>
            </div>

            {/* AI-Themed Graphic Preview */}
            <div className="glass-card anim-slide-up delay-1 anim-float" style={{ padding: 26, position: 'relative' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
                <span className="badge badge-blue">Skillora AI Workspace</span>
                <span className="badge badge-green">Gemini Powered</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {tools.map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <div
                      key={tool.title}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 14,
                        padding: 13,
                        borderRadius: 14,
                        background: 'var(--bg-input)',
                        border: '1px solid var(--border)',
                        transition: 'transform 0.2s ease, border-color 0.2s ease',
                      }}
                    >
                      <div
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 12,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: `${tool.color}18`,
                          color: tool.color,
                          flexShrink: 0,
                        }}
                      >
                        <Icon size={22} />
                      </div>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.94rem' }}>{tool.title}</div>
                        <div className="subtle" style={{ fontSize: '0.8rem' }}>{tool.desc.slice(0, 62)}...</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* B. Features */}
      <section id="features" style={{ padding: '76px 0' }}>
        <div className="container">
          <div style={{ textAlign: 'center', maxWidth: 620, margin: '0 auto 48px' }}>
            <span className="badge badge-purple" style={{ marginBottom: 12 }}>Why Skillora</span>
            <h2 style={{ fontSize: '2.1rem', fontWeight: 800, marginBottom: 12 }}>
              Built for focused learning and career growth
            </h2>
            <p className="muted">
              Every workflow combines real AI capabilities, strict usage tracking, and a distraction-free workspace.
            </p>
          </div>
          <div className="grid-4">
            {features.map((f) => {
              const Icon = f.icon;
              return (
                <div key={f.title} className="glass-card card-interactive" style={{ padding: 24 }}>
                  <div className="stat-icon" style={{ marginBottom: 16 }}>
                    <Icon size={22} />
                  </div>
                  <h3 style={{ fontSize: '1.08rem', marginBottom: 8 }}>{f.title}</h3>
                  <p className="muted" style={{ fontSize: '0.9rem', margin: 0 }}>{f.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* C. AI Tools */}
      <section id="tools" style={{ padding: '72px 0', background: 'var(--bg-elevated)', borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}>
        <div className="container">
          <div style={{ textAlign: 'center', maxWidth: 620, margin: '0 auto 48px' }}>
            <span className="badge badge-blue" style={{ marginBottom: 12 }}>Four Intelligent Tools</span>
            <h2 style={{ fontSize: '2.1rem', fontWeight: 800, marginBottom: 12 }}>
              Everything you need in one platform
            </h2>
          </div>
          <div className="grid-2">
            {tools.map((tool) => {
              const Icon = tool.icon;
              return (
                <div key={tool.title} className="glass-card card-interactive" style={{ padding: 28 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 14 }}>
                    <div
                      style={{
                        width: 50,
                        height: 50,
                        borderRadius: 14,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: `${tool.color}18`,
                        color: tool.color,
                      }}
                    >
                      <Icon size={26} />
                    </div>
                    <h3 style={{ fontSize: '1.22rem' }}>{tool.title}</h3>
                  </div>
                  <p className="muted" style={{ margin: '0 0 18px' }}>{tool.desc}</p>
                  <Link to="/register" className="btn btn-secondary btn-sm">
                    Try it free <ArrowRight size={14} />
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* D. Subscription Plans */}
      <section id="pricing" style={{ padding: '76px 0' }}>
        <div className="container">
          <div style={{ textAlign: 'center', maxWidth: 640, margin: '0 auto 48px' }}>
            <span className="badge badge-green" style={{ marginBottom: 12 }}>Simple Monthly Plans</span>
            <h2 style={{ fontSize: '2.1rem', fontWeight: 800, marginBottom: 12 }}>
              Start free, scale when you are ready
            </h2>
            <p className="muted">All paid plans last 30 days and use our simulated payment checkout (no real charges).</p>
          </div>
          <div className="grid-4">
            {plans.map((p) => (
              <div
                key={p.code}
                className="glass-card card-interactive"
                style={{
                  padding: 24,
                  display: 'flex',
                  flexDirection: 'column',
                  borderColor: p.is_recommended ? '#7c3aed' : undefined,
                  boxShadow: p.is_recommended ? '0 0 0 1px rgba(124,58,237,0.42), var(--shadow)' : undefined,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <h3 style={{ fontSize: '1.18rem' }}>{p.name}</h3>
                  {p.is_recommended && <span className="badge badge-purple">RECOMMENDED</span>}
                </div>
                <div style={{ marginBottom: 12 }}>
                  <span style={{ fontSize: '2.1rem', fontWeight: 800 }}>₹{Math.round(p.price_inr)}</span>
                  <span className="subtle"> / month</span>
                </div>
                <p className="subtle" style={{ minHeight: 40, marginBottom: 18 }}>{p.description}</p>
                <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 22px', display: 'flex', flexDirection: 'column', gap: 9, flex: 1 }}>
                  {(p.features || []).map((feat) => (
                    <li key={feat} style={{ display: 'flex', gap: 8, fontSize: '0.87rem', alignItems: 'flex-start' }}>
                      <Check size={16} color="#10b981" style={{ flexShrink: 0, marginTop: 2 }} />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  to="/register"
                  className={`btn btn-block ${p.is_recommended ? 'btn-primary' : 'btn-secondary'}`}
                >
                  Choose {p.name}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* E. About Skillora */}
      <section id="about" style={{ padding: '72px 0', background: 'var(--bg-elevated)', borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}>
        <div className="container">
          <div className="grid-2" style={{ gap: 40, alignItems: 'center' }}>
            <div>
              <span className="badge badge-purple" style={{ marginBottom: 12 }}>About Skillora</span>
              <h2 style={{ fontSize: '2rem', fontWeight: 800, marginBottom: 16 }}>
                Designed to help you learn smarter and land your next role
              </h2>
              <p className="muted" style={{ marginBottom: 14 }}>
                Whether you are a college student revising complex topics, a fresh graduate polishing your first resume,
                or an engineer preparing for technical interviews, Skillora brings focused AI coaching into one organized workspace.
              </p>
              <p className="muted" style={{ margin: 0 }}>
                Your learning history, usage analytics, and career prep stay organized, private, and accessible on desktop or mobile.
              </p>
            </div>
            <div className="grid-2" style={{ gap: 16 }}>
              <div className="card card-interactive">
                <div className="stat-value gradient-text">100%</div>
                <div className="subtle">Real Gemini-powered responses</div>
              </div>
              <div className="card card-interactive">
                <div className="stat-value gradient-text">30 Days</div>
                <div className="subtle">Clear paid cycle with auto-revert</div>
              </div>
              <div className="card card-interactive">
                <div className="stat-value gradient-text">10 MB</div>
                <div className="subtle">Secure PDF, DOCX & image uploads</div>
              </div>
              <div className="card card-interactive">
                <div className="stat-value gradient-text">Private</div>
                <div className="subtle">User-only AI history & files</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* F. FAQ */}
      <section id="faq" style={{ padding: '76px 0' }}>
        <div className="container" style={{ maxWidth: 820 }}>
          <div style={{ textAlign: 'center', marginBottom: 40 }}>
            <span className="badge badge-blue" style={{ marginBottom: 12 }}>FAQ</span>
            <h2 style={{ fontSize: '2rem', fontWeight: 800 }}>Frequently Asked Questions</h2>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {FAQS.map((item, idx) => (
              <div key={item.q} className="glass-card" style={{ padding: '16px 20px' }}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(openFaq === idx ? -1 : idx)}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    textAlign: 'left',
                    fontWeight: 700,
                    fontSize: '0.98rem',
                    padding: 0,
                  }}
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    size={18}
                    style={{
                      transform: openFaq === idx ? 'rotate(180deg)' : 'none',
                      transition: 'transform 0.2s ease',
                      flexShrink: 0,
                    }}
                  />
                </button>
                {openFaq === idx && (
                  <p className="muted anim-fade-in" style={{ marginTop: 12, marginBottom: 0, fontSize: '0.92rem' }}>
                    {item.a}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* G. Contact & Footer */}
      <section id="contact" style={{ padding: '72px 0', background: 'var(--bg-elevated)', borderTop: '1px solid var(--border)' }}>
        <div className="container">
          <div className="grid-2" style={{ gap: 40 }}>
            <div>
              <h2 style={{ fontSize: '1.9rem', fontWeight: 800, marginBottom: 12 }}>Contact Us</h2>
              <p className="muted" style={{ marginBottom: 18 }}>
                Have a question, feedback, or technical inquiry? Submit a message and our team will respond by email.
              </p>
              <p style={{ fontSize: '0.92rem' }}>
                <strong>Support Email:</strong>{' '}
                <a href={`mailto:${platformConfig.support_email}`} className="gradient-text">
                  {platformConfig.support_email}
                </a>
              </p>
            </div>
            <form onSubmit={handleContact} className="glass-card" style={{ padding: 24 }}>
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
                <label className="form-label">Subject</label>
                <input className="input" required value={contact.subject} onChange={(e) => setContact({ ...contact, subject: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">Message</label>
                <textarea className="textarea" required value={contact.message} onChange={(e) => setContact({ ...contact, message: e.target.value })} style={{ minHeight: 90 }} />
              </div>
              <button className="btn btn-primary" disabled={sending}>
                {sending ? 'Sending...' : 'Send Message'}
              </button>
            </form>
          </div>
        </div>
      </section>

      <footer style={{ borderTop: '1px solid var(--border)', padding: '32px 0' }}>
        <div
          className="container"
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}
        >
          <Logo size={30} showTagline />
          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: '0.88rem' }} className="muted">
            <Link to="/help-centre">Help Centre</Link>
            <Link to="/privacy">Privacy Statement</Link>
            <Link to="/terms">Terms of Use</Link>
            <Link to="/login">User Login</Link>
            <Link to="/login?role=admin">Admin Login</Link>
            <Link to="/register">Register</Link>
          </div>
          <div className="subtle">© {new Date().getFullYear()} Skillora. All rights reserved.</div>
        </div>
      </footer>
    </div>
  );
}
