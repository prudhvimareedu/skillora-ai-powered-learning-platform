import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Logo } from '../components/Logo';

export function LegalPage({ type }) {
  const content = {
    help: {
      title: 'Help Centre',
      sections: [
        ['Getting Started', 'Register for a free Skillora account to immediately receive daily access to AI Chat, Resume Analyzer, Text Summarizer, and Interview Preparation.'],
        ['AI Tool Quotas', 'Daily quotas reset every UTC day and monthly resume limits reset each calendar month. Failed AI provider calls never consume your quota.'],
        ['Simulated Subscriptions', 'All subscription payments on Skillora are simulated for demonstration. No real money is ever charged. Paid plans last 30 days and revert automatically to Free upon expiry.'],
        ['Support Contact', 'For account help or technical questions, use the Contact Us form on the landing page or inside your dashboard Help section.'],
      ],
    },
    privacy: {
      title: 'Privacy Statement',
      sections: [
        ['Data You Provide', 'We store your account name, email, optional mobile number, theme/language preferences, subscription records, and activity timestamps needed to deliver Skillora.'],
        ['Private AI Content', 'Your AI chat conversations, uploaded resumes, summaries, and mock interview responses belong exclusively to your account. Administrators cannot read private AI conversations or uploaded files.'],
        ['Security Controls', 'Passwords are hashed with bcrypt, sessions use revocable refresh tokens, and uploaded files enforce size and ownership checks.'],
        ['Your Rights', 'You can export your account data or submit an account deletion request at any time from your Account page.'],
      ],
    },
    terms: {
      title: 'Terms of Use',
      sections: [
        ['Acceptable Use', 'Use Skillora lawfully for learning, writing improvement, resume feedback, and interview preparation. Do not abuse APIs or upload malicious files.'],
        ['AI Advisory Disclaimer', 'AI-generated scores, resume feedback, and interview evaluations are advisory learning aids and do not guarantee employment, ATS selection, or exam outcomes.'],
        ['Simulated Billing', 'Subscription checkouts in Skillora are explicitly simulated and do not process real financial transactions.'],
        ['Service Availability', 'Skillora may occasionally enter maintenance mode for updates. Authorized administrators retain access during maintenance windows.'],
      ],
    },
  }[type] || { title: 'Information', sections: [] };

  return (
    <div style={{ minHeight: '100vh', padding: '32px 24px' }}>
      <div className="container" style={{ maxWidth: 820 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 28 }}>
          <Link to="/"><Logo size={34} showTagline /></Link>
          <Link to="/" className="btn btn-secondary btn-sm"><ArrowLeft size={15} /> Back Home</Link>
        </div>
        <div className="glass-card" style={{ padding: 34 }}>
          <h1 style={{ fontSize: '2rem', marginBottom: 24 }}>{content.title}</h1>
          {content.sections.map(([heading, body]) => (
            <div key={heading} style={{ marginBottom: 22 }}>
              <h3 style={{ fontSize: '1.12rem', marginBottom: 6 }}>{heading}</h3>
              <p className="muted" style={{ margin: 0 }}>{body}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
