import React, { useEffect, useState } from 'react';
import { Check, Copy, FileText, Trash2 } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { api, getErrorMessage } from '../../services/api';

export function TextSummarizerPage() {
  const { showToast, t } = useApp();
  const [text, setText] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState([]);
  const [usage, setUsage] = useState(null);

  const loadMeta = () => {
    api.get('/api/ai/summarizer/history').then((r) => setHistory(r.data.items || [])).catch(() => {});
    api.get('/api/subscriptions/usage').then((r) => setUsage(r.data.summarizer)).catch(() => {});
  };

  useEffect(() => {
    loadMeta();
  }, []);

  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
  const charCount = text.length;

  const handleSummarize = async (e) => {
    e.preventDefault();
    if (charCount < 20) {
      showToast('Please paste at least 20 characters of text.', 'warning');
      return;
    }
    setLoading(true);
    try {
      const res = await api.post('/api/ai/summarizer/summarize', { text });
      setResult(res.data);
      loadMeta();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = () => {
    if (!result?.summary) return;
    navigator.clipboard.writeText(result.summary);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDelete = async (id) => {
    try {
      await api.delete(`/api/ai/summarizer/${id}`);
      setHistory((prev) => prev.filter((x) => x.id !== id));
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('toolSummarizerTitle')}</h1>
          <p className="muted" style={{ marginTop: 6, marginBottom: 0 }}>
            Generates concise summaries grounded strictly in your source text without adding outside facts.
          </p>
        </div>
        {usage && <span className="badge badge-blue">{usage.remaining}/{usage.limit} left today</span>}
      </div>

      <div className="grid-2" style={{ marginBottom: 22 }}>
        <form onSubmit={handleSummarize} className="card">
          <div className="card-header">
            <h3 className="card-title">Source Text</h3>
            <span className="subtle">{wordCount} words • {charCount} chars</span>
          </div>
          <textarea
            className="textarea"
            style={{ minHeight: 280, marginBottom: 14 }}
            placeholder="Paste articles, lecture notes, reports, or documentation here..."
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button className="btn btn-primary btn-block btn-lg" disabled={loading}>
            {loading ? <><div className="spinner spinner-sm" /> Summarizing...</> : <><FileText size={18} /> Summarize Text</>}
          </button>
        </form>

        <div className="card" style={{ display: 'flex', flexDirection: 'column' }}>
          <div className="card-header">
            <h3 className="card-title">Summary Output</h3>
            {result?.summary && (
              <button className="btn btn-secondary btn-sm" onClick={handleCopy}>
                {copied ? <><Check size={14} /> {t('copied')}</> : <><Copy size={14} /> {t('copy')}</>}
              </button>
            )}
          </div>
          {result ? (
            <div style={{ flex: 1 }}>
              <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.7, marginBottom: 14 }}>{result.summary}</div>
              <div className="subtle">
                Reduced from {result.input_word_count} words to {result.summary_word_count} words.
              </div>
            </div>
          ) : (
            <div style={{ margin: 'auto', textAlign: 'center', padding: 36 }} className="muted">
              Your generated summary will appear here.
            </div>
          )}
        </div>
      </div>

      {history.length > 0 && (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Recent Summaries</h3>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {history.map((h) => (
              <div key={h.id} style={{ padding: 14, borderRadius: 12, border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', gap: 14 }}>
                <div style={{ flex: 1 }}>
                  <div className="subtle" style={{ fontSize: '0.78rem', marginBottom: 4 }}>
                    {new Date(h.created_at).toLocaleString()} • {h.input_word_count} → {h.summary_word_count} words
                  </div>
                  <div style={{ fontSize: '0.9rem', whiteSpace: 'pre-wrap' }}>{h.summary_text}</div>
                </div>
                <button className="btn btn-ghost btn-sm" style={{ color: '#f87171', alignSelf: 'flex-start' }} onClick={() => handleDelete(h.id)}>
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
