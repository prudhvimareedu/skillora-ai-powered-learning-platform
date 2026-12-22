import React, { useEffect, useState } from 'react';
import { FileSearch, Trash2, UploadCloud } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { api, getErrorMessage } from '../../services/api';

export function ResumeAnalyzerPage() {
  const { showToast, t } = useApp();
  const [file, setFile] = useState(null);
  const [jobDesc, setJobDesc] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [usage, setUsage] = useState(null);

  const loadMeta = () => {
    api.get('/api/ai/resume/history').then((r) => setHistory(r.data.items || [])).catch(() => {});
    api.get('/api/subscriptions/usage').then((r) => setUsage(r.data.resume)).catch(() => {});
  };

  useEffect(() => {
    loadMeta();
  }, []);

  const handleAnalyze = async (e) => {
    e.preventDefault();
    if (!file) {
      showToast('Please select a PDF or DOCX resume.', 'warning');
      return;
    }
    setAnalyzing(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('job_description', jobDesc);
      const res = await api.post('/api/ai/resume/analyze', fd);
      setResult(res.data);
      showToast('Resume analyzed successfully!', 'success');
      loadMeta();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setAnalyzing(false);
    }
  };

  const openHistoryItem = async (id) => {
    try {
      const res = await api.get(`/api/ai/resume/${id}`);
      setResult(res.data);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const deleteItem = async (id) => {
    try {
      await api.delete(`/api/ai/resume/${id}`);
      setHistory((prev) => prev.filter((h) => h.id !== id));
      if (result?.id === id) setResult(null);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const r = result?.report;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('toolResumeTitle')}</h1>
          <p className="muted" style={{ marginTop: 6, marginBottom: 0 }}>
            Upload a PDF or DOCX resume (max 10 MB) for structured scoring, ATS review, and sentence rewrites.
          </p>
        </div>
        {usage && <span className="badge badge-blue">{usage.remaining}/{usage.limit} left this month</span>}
      </div>

      <div className="grid-2" style={{ marginBottom: 22 }}>
        <form onSubmit={handleAnalyze} className="card">
          <div className="form-group">
            <label className="form-label">Resume File (PDF or DOCX, max 10 MB)</label>
            <label
              style={{
                border: '2px dashed var(--border-strong)',
                borderRadius: 14,
                padding: 26,
                textAlign: 'center',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <UploadCloud size={30} color="var(--brand-primary)" />
              <span style={{ fontWeight: 600 }}>{file ? file.name : 'Click to choose PDF or DOCX'}</span>
              <span className="subtle">{file ? `${(file.size / 1024 / 1024).toFixed(2)} MB` : 'Max size: 10 MB'}</span>
              <input
                type="file"
                accept=".pdf,.docx"
                style={{ display: 'none' }}
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
            </label>
          </div>
          <div className="form-group">
            <label className="form-label">Target Job Description (Optional)</label>
            <textarea
              className="textarea"
              placeholder="Paste a job description for tailored keyword & ATS matching..."
              value={jobDesc}
              onChange={(e) => setJobDesc(e.target.value)}
            />
          </div>
          <button className="btn btn-primary btn-block btn-lg" disabled={analyzing}>
            {analyzing ? <><div className="spinner spinner-sm" /> Analyzing Resume...</> : <><FileSearch size={18} /> Analyze Resume</>}
          </button>
        </form>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Past Analyses</h3>
          </div>
          {history.length === 0 ? (
            <p className="subtle">No resumes analyzed yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {history.map((h) => (
                <div
                  key={h.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: 12,
                    borderRadius: 10,
                    border: '1px solid var(--border)',
                    gap: 10,
                  }}
                >
                  <div style={{ cursor: 'pointer', flex: 1 }} onClick={() => openHistoryItem(h.id)}>
                    <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{h.filename}</div>
                    <div className="subtle" style={{ fontSize: '0.78rem' }}>
                      Score: {h.overall_score}/100 • ATS: {h.ats_score}/100 • {new Date(h.created_at).toLocaleDateString()}
                    </div>
                  </div>
                  <button className="btn btn-ghost btn-sm" style={{ color: '#f87171' }} onClick={() => deleteItem(h.id)}>
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {r && (
        <div className="card">
          <div className="card-header">
            <h2>Analysis Report: {result.filename}</h2>
            <div style={{ display: 'flex', gap: 10 }}>
              <span className="badge badge-purple" style={{ fontSize: '0.9rem', padding: '6px 12px' }}>
                Overall Score: {result.overall_score}/100
              </span>
              <span className="badge badge-blue" style={{ fontSize: '0.9rem', padding: '6px 12px' }}>
                ATS Score: {result.ats_score}/100
              </span>
            </div>
          </div>

          <div className="alert alert-info" style={{ fontSize: '0.84rem' }}>
            {r.disclaimer || 'This AI score is advisory feedback only and does not guarantee employment or ATS selection.'}
          </div>

          {r.summary && <p className="muted" style={{ marginBottom: 20 }}>{r.summary}</p>}

          <div className="grid-2" style={{ marginBottom: 20 }}>
            <div>
              <h3 style={{ marginBottom: 8, color: '#34d399' }}>Strengths</h3>
              <ul>{(r.feedback?.strengths || []).map((x, i) => <li key={i}>{x}</li>)}</ul>
            </div>
            <div>
              <h3 style={{ marginBottom: 8, color: '#f87171' }}>Weaknesses</h3>
              <ul>{(r.feedback?.weaknesses || []).map((x, i) => <li key={i}>{x}</li>)}</ul>
            </div>
            <div>
              <h3 style={{ marginBottom: 8 }}>Missing Information</h3>
              <ul>{(r.feedback?.missing_information || []).map((x, i) => <li key={i}>{x}</li>)}</ul>
            </div>
            <div>
              <h3 style={{ marginBottom: 8 }}>Grammar & Formatting</h3>
              <ul>
                {(r.feedback?.grammar_mistakes || []).map((x, i) => <li key={`g${i}`}>{x}</li>)}
                {(r.feedback?.formatting_suggestions || []).map((x, i) => <li key={`f${i}`}>{x}</li>)}
              </ul>
            </div>
          </div>

          <div className="grid-2" style={{ marginBottom: 20 }}>
            <div className="glass-card" style={{ padding: 18 }}>
              <h3 style={{ marginBottom: 8 }}>ATS Keywords Found</h3>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {(r.ats_analysis?.keywords_found || []).map((k, i) => <span key={i} className="badge badge-green">{k}</span>)}
              </div>
            </div>
            <div className="glass-card" style={{ padding: 18 }}>
              <h3 style={{ marginBottom: 8 }}>Missing Keywords</h3>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {(r.ats_analysis?.missing_keywords || []).map((k, i) => <span key={i} className="badge badge-amber">{k}</span>)}
              </div>
            </div>
          </div>

          {r.improvements?.suggested_summary && (
            <div className="glass-card" style={{ padding: 18, marginBottom: 18 }}>
              <h3 style={{ marginBottom: 8 }}>Suggested Professional Summary</h3>
              <p className="muted" style={{ margin: 0 }}>{r.improvements.suggested_summary}</p>
            </div>
          )}

          {(r.improvements?.sentence_rewrites || []).length > 0 && (
            <div>
              <h3 style={{ marginBottom: 10 }}>Suggested Sentence Rewrites</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {r.improvements.sentence_rewrites.map((rw, i) => (
                  <div key={i} className="glass-card" style={{ padding: 14, fontSize: '0.9rem' }}>
                    <div className="subtle"><strong>Before:</strong> {rw.original}</div>
                    <div style={{ color: '#34d399', marginTop: 4 }}><strong>After:</strong> {rw.improved}</div>
                    {rw.reason && <div className="subtle" style={{ marginTop: 4 }}>{rw.reason}</div>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
