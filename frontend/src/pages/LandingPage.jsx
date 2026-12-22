import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BrainCircuit,
  Check,
  CheckCircle2,
  ChevronDown,
  FileSearch,
  FileText,
  Globe,
  Menu,
  MessageSquareCode,
  Moon,
  Send,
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
import { CinematicBloomScene, HeroAmbientCanvas } from '../components/CinematicHeroScene';
import { useApp } from '../contexts/AppContext';
import { useScrollReveal } from '../hooks/useScrollReveal';
import { api, getErrorMessage } from '../services/api';

const ENQUIRY_CATEGORIES = [
  'General Enquiry',
  'Technical Support',
  'Account Issues',
  'Subscription and Billing',
  'AI Tools Support',
  'Feedback and Suggestions',
  'Other',
];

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
  const [activeNav, setActiveNav] = useState('features');

  const [contact, setContact] = useState({
    full_name: '',
    email: '',
    subject: '',
    category: 'General Enquiry',
    message: '',
  });
  const [contactErrors, setContactErrors] = useState({});
  const [contactSuccess, setContactSuccess] = useState('');
  const [contactError, setContactError] = useState('');
  const [sending, setSending] = useState(false);

  useScrollReveal();

  useEffect(() => {
    api.get('/api/subscriptions/plans').then((res) => setPlans(res.data.plans || [])).catch(() => {});
  }, []);

  // Pre-fill available name/email when authenticated (still editable)
  useEffect(() => {
    if (user) {
      setContact((prev) => ({
        ...prev,
        full_name: prev.full_name || user.full_name || '',
        email: prev.email || user.email || '',
      }));
    }
  }, [user]);

  const closeMobile = () => setMobileMenuOpen(false);

  const validateContact = () => {
    const errs = {};
    if (contact.full_name.trim().length < 2) errs.full_name = 'Please enter your full name (min 2 characters).';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email.trim())) errs.email = 'Please enter a valid email address.';
    if (contact.subject.trim().length < 3) errs.subject = 'Subject must be at least 3 characters.';
    if (contact.message.trim().length < 10) errs.message = 'Message must be at least 10 characters.';
    if (contact.message.length > 5000) errs.message = 'Message cannot exceed 5,000 characters.';
    setContactErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleContact = async (e) => {
    e.preventDefault();
    if (sending) return;
    setContactSuccess('');
    setContactError('');
    if (!validateContact()) return;

    setSending(true);
    try {
      const res = await api.post('/api/enquiries', {
        full_name: contact.full_name.trim(),
        email: contact.email.trim(),
        subject: contact.subject.trim(),
        category: contact.category,
        message: contact.message.trim(),
      });
      setContactSuccess(res.data.message);
      showToast(`Enquiry submitted (${res.data.enquiry_uid})`, 'success');
      setContact((prev) => ({
        full_name: user?.full_name || '',
        email: user?.email || '',
        subject: '',
        category: prev.category,
        message: '',
      }));
      setContactErrors({});
    } catch (err) {
      const msg = getErrorMessage(err, 'Could not submit your enquiry. Please try again.');
      setContactError(msg);
      showToast(msg, 'error');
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
  const navLinks = [
    ['features', 'Features'],
    ['tools', 'AI Tools'],
    ['pricing', 'Pricing'],
    ['about', 'About'],
    ['faq', 'FAQ'],
    ['contact', 'Contact'],
  ];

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
            {navLinks.map(([id, label]) => (
              <a
                key={id}
                href={`#${id}`}
                className={activeNav === id ? 'is-active' : ''}
                onClick={() => setActiveNav(id)}
              >
                {label}
              </a>
            ))}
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
                <Link to="/login" className="btn btn-secondary btn-sm">{t('login')}</Link>
                <Link to="/register" className="btn btn-primary btn-sm">{t('getStarted')}</Link>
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
            {navLinks.map(([id, label]) => (
              <a key={id} href={`#${id}`} className="landing-mobile-link" onClick={closeMobile}>
                {label}
              </a>
            ))}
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

      {/* A. Cinematic Blooming Flower & Butterfly Hero */}
      <section className="hero-bg" style={{ padding: '72px 0 80px' }}>
        <HeroAmbientCanvas />
        <div className="container">
          <div className="grid-2" style={{ alignItems: 'center', gap: 40 }}>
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

              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
                <Link to="/login" className="btn btn-primary btn-lg">
                  <User size={18} /> Continue as User
                </Link>
                <Link to="/login?role=admin" className="btn btn-secondary btn-lg">
                  <Shield size={18} /> Continue as Admin
                </Link>
              </div>
              <div style={{ marginBottom: 28 }}>
                <Link
                  to="/register"
                  className="gradient-text"
                  style={{ fontWeight: 600, fontSize: '0.94rem', display: 'inline-flex', alignItems: 'center', gap: 5 }}
                >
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

            <div className="anim-slide-up delay-1">
              <CinematicBloomScene />
            </div>
          </div>
        </div>
      </section>

      {/* B. Features */}
      <section id="features" style={{ padding: '76px 0' }}>
        <div className="container">
          <div className="reveal" style={{ textAlign: 'center', maxWidth: 620, margin: '0 auto 48px' }}>
            <span className="badge badge-purple" style={{ marginBottom: 12 }}>Why Skillora</span>
            <h2 style={{ fontSize: '2.1rem', fontWeight: 800, marginBottom: 12 }}>
              Built for focused learning and career growth
            </h2>
            <p className="muted">
              Every workflow combines real AI capabilities, strict usage tracking, and a distraction-free workspace.
            </p>
          </div>
          <div className="grid-4">
            {features.map((f, i) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.title}
                  className={`glass-card card-interactive reveal delay-${(i % 3) + 1}`}
                  style={{ padding: 24 }}
                >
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
          <div className="reveal" style={{ textAlign: 'center', maxWidth: 620, margin: '0 auto 48px' }}>
            <span className="badge badge-blue" style={{ marginBottom: 12 }}>Four Intelligent Tools</span>
            <h2 style={{ fontSize: '2.1rem', fontWeight: 800, marginBottom: 12 }}>
              Everything you need in one platform
            </h2>
          </div>
          <div className="grid-2">
            {tools.map((tool, i) => {
              const Icon = tool.icon;
              return (
                <div
                  key={tool.title}
                  className={`glass-card card-interactive reveal delay-${(i % 2) + 1}`}
                  style={{ padding: 28 }}
                >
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
          <div className="reveal" style={{ textAlign: 'center', maxWidth: 640, margin: '0 auto 48px' }}>
            <span className="badge badge-green" style={{ marginBottom: 12 }}>Simple Monthly Plans</span>
            <h2 style={{ fontSize: '2.1rem', fontWeight: 800, marginBottom: 12 }}>
              Start free, scale when you are ready
            </h2>
            <p className="muted">All paid plans last 30 days and use our simulated payment checkout (no real charges).</p>
          </div>
          <div className="grid-4">
            {plans.map((p, i) => (
              <div
                key={p.code}
                className={`glass-card card-interactive reveal delay-${(i % 3) + 1}`}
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
                <Link to="/register" className={`btn btn-block ${p.is_recommended ? 'btn-primary' : 'btn-secondary'}`}>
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
          <div className="grid-2 reveal" style={{ gap: 40, alignItems: 'center' }}>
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

      {/* F. FAQ with Smooth CSS Accordion */}
      <section id="faq" style={{ padding: '76px 0' }}>
        <div className="container reveal" style={{ maxWidth: 820 }}>
          <div style={{ textAlign: 'center', marginBottom: 40 }}>
            <span className="badge badge-blue" style={{ marginBottom: 12 }}>FAQ</span>
            <h2 style={{ fontSize: '2rem', fontWeight: 800 }}>Frequently Asked Questions</h2>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="glass-card" style={{ padding: '16px 20px' }}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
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
                      gap: 12,
                    }}
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      size={18}
                      style={{
                        transform: isOpen ? 'rotate(180deg)' : 'none',
                        transition: 'transform 0.25s ease',
                        flexShrink: 0,
                      }}
                    />
                  </button>
                  <div className={`faq-body ${isOpen ? 'open' : ''}`}>
                    <div className="faq-body-inner">
                      <p className="muted" style={{ marginTop: 12, marginBottom: 0, fontSize: '0.92rem' }}>
                        {item.a}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* G. Contact Enquiry Management Form & Footer */}
      <section id="contact" style={{ padding: '72px 0', background: 'var(--bg-elevated)', borderTop: '1px solid var(--border)' }}>
        <div className="container reveal">
          <div className="grid-2" style={{ gap: 40, alignItems: 'start' }}>
            <div>
              <span className="badge badge-purple" style={{ marginBottom: 12 }}>Get in Touch</span>
              <h2 style={{ fontSize: '1.95rem', fontWeight: 800, marginBottom: 12 }}>Contact Us</h2>
              <p className="muted" style={{ marginBottom: 18 }}>
                Submit an enquiry directly to the Skillora team. Both visitors and registered users are welcome — no login required.
              </p>
              <p style={{ fontSize: '0.92rem', marginBottom: 10 }}>
                <strong>Support Email:</strong>{' '}
                <a href={`mailto:${platformConfig.support_email}`} className="gradient-text">
                  {platformConfig.support_email}
                </a>
              </p>
              <div className="glass-card" style={{ padding: 16, fontSize: '0.88rem' }}>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>Tracked Enquiry Workflow</div>
                <div className="subtle">Every enquiry receives a unique reference ID (e.g., ENQ-...) and is reviewed inside our admin console.</div>
              </div>
            </div>

            <form onSubmit={handleContact} noValidate className="glass-card" style={{ padding: 26 }}>
              {contactSuccess && (
                <div className="alert alert-success">
                  <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{contactSuccess}</span>
                </div>
              )}
              {contactError && <div className="alert alert-danger">{contactError}</div>}

              <div className="grid-2" style={{ gap: 12 }}>
                <div className="form-group">
                  <label className="form-label" htmlFor="enq-name">Full Name *</label>
                  <input
                    id="enq-name"
                    className="input"
                    maxLength={150}
                    placeholder="Enter your full name"
                    value={contact.full_name}
                    onChange={(e) => setContact({ ...contact, full_name: e.target.value })}
                  />
                  {contactErrors.full_name && <span style={{ color: '#ef4444', fontSize: '0.78rem' }}>{contactErrors.full_name}</span>}
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="enq-email">Email Address *</label>
                  <input
                    id="enq-email"
                    className="input"
                    type="email"
                    maxLength={255}
                    placeholder="you@example.com"
                    value={contact.email}
                    onChange={(e) => setContact({ ...contact, email: e.target.value })}
                  />
                  {contactErrors.email && <span style={{ color: '#ef4444', fontSize: '0.78rem' }}>{contactErrors.email}</span>}
                </div>
              </div>

              <div className="grid-2" style={{ gap: 12 }}>
                <div className="form-group">
                  <label className="form-label" htmlFor="enq-subject">Subject *</label>
                  <input
                    id="enq-subject"
                    className="input"
                    maxLength={200}
                    placeholder="Brief topic of your enquiry"
                    value={contact.subject}
                    onChange={(e) => setContact({ ...contact, subject: e.target.value })}
                  />
                  {contactErrors.subject && <span style={{ color: '#ef4444', fontSize: '0.78rem' }}>{contactErrors.subject}</span>}
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="enq-category">Enquiry Category *</label>
                  <select
                    id="enq-category"
                    className="select"
                    value={contact.category}
                    onChange={(e) => setContact({ ...contact, category: e.target.value })}
                  >
                    {ENQUIRY_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              </div>

              <div className="form-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="form-label" htmlFor="enq-message">Message *</label>
                  <span className="subtle" style={{ fontSize: '0.76rem' }}>{contact.message.length}/5000</span>
                </div>
                <textarea
                  id="enq-message"
                  className="textarea"
                  maxLength={5000}
                  placeholder="Describe your question, feedback, or issue in detail..."
                  value={contact.message}
                  onChange={(e) => setContact({ ...contact, message: e.target.value })}
                  style={{ minHeight: 110 }}
                />
                {contactErrors.message && <span style={{ color: '#ef4444', fontSize: '0.78rem' }}>{contactErrors.message}</span>}
              </div>

              <button className="btn btn-primary btn-block" disabled={sending}>
                {sending ? <><div className="spinner spinner-sm" /> Submitting...</> : <><Send size={16} /> Submit Enquiry</>}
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
