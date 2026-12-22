import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BrainCircuit, FileSearch, FileText, MessageSquareCode } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { api } from '../../services/api';

export function AIToolsHub() {
  const { t } = useApp();
  const [usage, setUsage] = useState({});

  useEffect(() => {
    api.get('/api/subscriptions/usage').then((res) => setUsage(res.data || {})).catch(() => {});
  }, []);

  const tools = [
    { key: 'chat', title: t('toolChatTitle'), desc: t('toolChatDesc'), to: '/dashboard/tools/chat', icon: MessageSquareCode, color: '#1e4d6b' },
    { key: 'resume', title: t('toolResumeTitle'), desc: t('toolResumeDesc'), to: '/dashboard/tools/resume', icon: FileSearch, color: '#1f6f68' },
    { key: 'summarizer', title: t('toolSummarizerTitle'), desc: t('toolSummarizerDesc'), to: '/dashboard/tools/summarizer', icon: FileText, color: '#5a627a' },
    { key: 'interview', title: t('toolInterviewTitle'), desc: t('toolInterviewDesc'), to: '/dashboard/tools/interview', icon: BrainCircuit, color: '#9c732e' },
  ];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('navAITools')}</h1>
          <p className="muted" style={{ marginTop: 6, marginBottom: 0 }}>
            Powered by Google Gemini with real-time usage tracking against your subscription plan.
          </p>
        </div>
      </div>

      <div className="grid-2">
        {tools.map((tool) => {
          const Icon = tool.icon;
          const u = usage[tool.key] || { used: 0, limit: 0, remaining: 0, period: 'daily' };
          const pct = u.limit > 0 ? Math.min(100, Math.round((u.used / u.limit) * 100)) : 0;
          return (
            <div key={tool.key} className="glass-card card-interactive" style={{ padding: 26, display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: 15,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: `${tool.color}22`,
                    color: tool.color,
                  }}
                >
                  <Icon size={26} />
                </div>
                <span className="badge badge-slate">
                  {u.remaining}/{u.limit} {u.period === 'daily' ? 'today' : 'this month'} left
                </span>
              </div>
              <div>
                <h2 style={{ fontSize: '1.25rem', marginBottom: 8 }}>{tool.title}</h2>
                <p className="muted" style={{ margin: 0 }}>{tool.desc}</p>
              </div>
              <div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${pct}%` }} />
                </div>
                <div className="subtle" style={{ marginTop: 6, fontSize: '0.8rem' }}>
                  {u.used} used of {u.limit} ({u.period})
                </div>
              </div>
              <Link to={tool.to} className="btn btn-primary" style={{ alignSelf: 'flex-start' }}>
                {t('openTool')} <ArrowRight size={16} />
              </Link>
            </div>
          );
        })}
      </div>
    </div>
  );
}
