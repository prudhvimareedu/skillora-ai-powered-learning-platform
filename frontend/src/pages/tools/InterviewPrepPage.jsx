import React, { useEffect, useState } from 'react';
import { Award, BrainCircuit, Image as ImageIcon, Paperclip, Play, Send } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { api, getErrorMessage } from '../../services/api';

const PRESET_ROLES = [
  'Software Developer',
  'Java Developer',
  'Python Developer',
  'Web Developer',
  'Data Analyst',
  'AI/ML Engineer',
  'Custom Role',
];

export function InterviewPrepPage() {
  const { showToast, t } = useApp();
  const [roleChoice, setRoleChoice] = useState('Software Developer');
  const [customRole, setCustomRole] = useState('');
  const [difficulty, setDifficulty] = useState('Medium');
  const [totalQuestions, setTotalQuestions] = useState(5);
  const [contextFile, setContextFile] = useState(null);

  const [session, setSession] = useState(null);
  const [sessionsHistory, setSessionsHistory] = useState([]);
  const [answer, setAnswer] = useState('');
  const [answerFile, setAnswerFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [usage, setUsage] = useState(null);

  const loadMeta = () => {
    api.get('/api/ai/interview/sessions').then((r) => setSessionsHistory(r.data.sessions || [])).catch(() => {});
    api.get('/api/subscriptions/usage').then((r) => setUsage(r.data.interview)).catch(() => {});
  };

  useEffect(() => {
    loadMeta();
  }, []);

  const handleStart = async (e) => {
    e.preventDefault();
    const role = roleChoice === 'Custom Role' ? customRole.trim() : roleChoice;
    if (!role) {
      showToast('Please enter a custom job role.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('job_role', role);
      fd.append('difficulty', difficulty);
      fd.append('total_questions', String(totalQuestions));
      if (contextFile) fd.append('attachment', contextFile);
      const res = await api.post('/api/ai/interview/sessions', fd);
      setSession(res.data);
      setContextFile(null);
      loadMeta();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitAnswer = async (e) => {
    e.preventDefault();
    if (!session || (!answer.trim() && !answerFile)) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('answer', answer.trim());
      if (answerFile) fd.append('attachment', answerFile);
      const res = await api.post(`/api/ai/interview/sessions/${session.id}/answer`, fd);
      setSession(res.data);
      setAnswer('');
      setAnswerFile(null);
      if (res.data?.next_question_error) {
        showToast(res.data.next_question_error, 'warning');
      }
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleComplete = async () => {
    if (!session) return;
    setBusy(true);
    try {
      const res = await api.post(`/api/ai/interview/sessions/${session.id}/complete`);
      setSession(res.data);
      showToast('Final interview report generated!', 'success');
      loadMeta();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const openSession = async (id) => {
    try {
      const res = await api.get(`/api/ai/interview/sessions/${id}`);
      setSession(res.data);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const currentQuestion = session?.questions?.find((q) => !q.user_answer);
  const answeredCount = session?.questions?.filter((q) => q.user_answer).length || 0;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('toolInterviewTitle')}</h1>
          <p className="muted" style={{ marginTop: 6, marginBottom: 0 }}>
            Practice one question at a time. Quota counts once per interview session, not per question.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          {usage && <span className="badge badge-green">{usage.remaining}/{usage.limit} sessions left today</span>}
          {session && <button className="btn btn-secondary btn-sm" onClick={() => setSession(null)}>New Interview</button>}
        </div>
      </div>

      {!session ? (
        <div className="grid-2">
          <form onSubmit={handleStart} className="card">
            <h3 className="card-title" style={{ marginBottom: 16 }}>Configure Mock Interview</h3>
            <div className="form-group">
              <label className="form-label">Job Role</label>
              <select className="select" value={roleChoice} onChange={(e) => setRoleChoice(e.target.value)}>
                {PRESET_ROLES.map((r) => <option key={r}>{r}</option>)}
              </select>
            </div>
            {roleChoice === 'Custom Role' && (
              <div className="form-group">
                <label className="form-label">Custom Job Role</label>
                <input className="input" placeholder="e.g. Cloud DevOps Engineer" value={customRole} onChange={(e) => setCustomRole(e.target.value)} required />
              </div>
            )}
            <div className="grid-2" style={{ gap: 12 }}>
              <div className="form-group">
                <label className="form-label">Difficulty</label>
                <select className="select" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
                  <option>Easy</option>
                  <option>Medium</option>
                  <option>Hard</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Questions</label>
                <select className="select" value={totalQuestions} onChange={(e) => setTotalQuestions(Number(e.target.value))}>
                  {[3, 5, 7, 10].map((n) => <option key={n} value={n}>{n} questions</option>)}
                </select>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Optional Context File / Image (Resume, JD, Diagram)</label>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                  <Paperclip size={15} /> Attach File
                  <input type="file" style={{ display: 'none' }} accept=".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp" onChange={(e) => setContextFile(e.target.files?.[0] || null)} />
                </label>
                <span className="subtle">{contextFile ? contextFile.name : 'No file selected'}</span>
              </div>
            </div>
            <button className="btn btn-primary btn-block btn-lg" disabled={busy}>
              {busy ? <><div className="spinner spinner-sm" /> Starting...</> : <><Play size={16} /> Start Interview</>}
            </button>
          </form>

          <div className="card">
            <h3 className="card-title" style={{ marginBottom: 14 }}>Interview History</h3>
            {sessionsHistory.length === 0 ? (
              <p className="subtle">No mock interviews completed yet.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {sessionsHistory.map((s) => (
                  <div
                    key={s.id}
                    onClick={() => openSession(s.id)}
                    style={{ padding: 12, borderRadius: 10, border: '1px solid var(--border)', cursor: 'pointer' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong>{s.job_role}</strong>
                      <span className={`badge ${s.status === 'completed' ? 'badge-green' : 'badge-amber'}`}>
                        {s.status === 'completed' ? `${s.overall_score}/100` : 'In Progress'}
                      </span>
                    </div>
                    <div className="subtle" style={{ fontSize: '0.78rem' }}>
                      {s.difficulty} • {new Date(s.created_at).toLocaleDateString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
              <div>
                <h2 style={{ fontSize: '1.25rem' }}>{session.job_role} — {session.difficulty}</h2>
                <div className="subtle">{answeredCount}/{session.total_questions} questions answered</div>
              </div>
              {session.status !== 'completed' && answeredCount > 0 && (
                <button className="btn btn-success btn-sm" onClick={handleComplete} disabled={busy}>
                  <Award size={15} /> Finish & Generate Report
                </button>
              )}
            </div>
          </div>

          {/* Answered Questions & Feedback */}
          {session.questions.filter((q) => q.user_answer).map((q) => (
            <div key={q.id} className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <strong>Q{q.question_index + 1}: {q.question_text}</strong>
                <span className="badge badge-purple">{q.score}/10</span>
              </div>
              <p className="muted" style={{ background: 'var(--bg-input)', padding: 12, borderRadius: 10 }}>
                <strong>Your Answer:</strong> {q.user_answer}
              </p>
              {q.feedback && (
                <div style={{ fontSize: '0.9rem' }}>
                  <p style={{ marginBottom: 6 }}>{q.feedback.summary}</p>
                  {(q.feedback.improvement_suggestions || []).length > 0 && (
                    <ul style={{ margin: '4px 0 0', color: 'var(--text-secondary)' }}>
                      {q.feedback.improvement_suggestions.map((tip, i) => <li key={i}>{tip}</li>)}
                    </ul>
                  )}
                </div>
              )}
            </div>
          ))}

          {/* Current Active Question */}
          {session.status !== 'completed' && currentQuestion && (
            <form onSubmit={handleSubmitAnswer} className="card" style={{ borderColor: 'var(--brand-primary)' }}>
              <div className="badge badge-blue" style={{ marginBottom: 10 }}>
                Question {currentQuestion.question_index + 1} of {session.total_questions}
              </div>
              <h3 style={{ fontSize: '1.18rem', marginBottom: 16 }}>{currentQuestion.question_text}</h3>
              <textarea
                className="textarea"
                style={{ minHeight: 130, marginBottom: 12 }}
                placeholder="Type your detailed interview answer..."
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                    <Paperclip size={15} /> Attach
                    <input type="file" style={{ display: 'none' }} accept=".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp" onChange={(e) => setAnswerFile(e.target.files?.[0] || null)} />
                  </label>
                  <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                    <ImageIcon size={15} /> Image
                    <input type="file" style={{ display: 'none' }} accept=".png,.jpg,.jpeg,.webp" onChange={(e) => setAnswerFile(e.target.files?.[0] || null)} />
                  </label>
                  {answerFile && <span className="subtle">{answerFile.name}</span>}
                </div>
                <button className="btn btn-primary" disabled={busy}>
                  {busy ? <><div className="spinner spinner-sm" /> Evaluating...</> : <><Send size={15} /> Submit Answer</>}
                </button>
              </div>
            </form>
          )}

          {/* Recovery notice if next question could not be generated after evaluation */}
          {session.status !== 'completed' && !currentQuestion && answeredCount > 0 && (
            <div className="alert alert-warning">
              <span>
                All available questions have been answered and evaluated. Click <strong>Finish &amp; Generate Report</strong> above to get your final interview report.
              </span>
            </div>
          )}

          {/* Final Report */}
          {session.report && (
            <div className="card" style={{ borderColor: '#10b981' }}>
              <div className="card-header">
                <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <BrainCircuit size={22} color="#10b981" /> Final Interview Report
                </h2>
                <span className="badge badge-green" style={{ fontSize: '1rem', padding: '6px 14px' }}>
                  {session.report.overall_score}/100
                </span>
              </div>
              {session.report.verdict && <p><strong>Verdict:</strong> {session.report.verdict}</p>}
              <div className="grid-2" style={{ marginBottom: 16 }}>
                <div>
                  <h4 style={{ color: '#34d399', marginBottom: 6 }}>Strengths</h4>
                  <ul>{(session.report.strengths || []).map((x, i) => <li key={i}>{x}</li>)}</ul>
                </div>
                <div>
                  <h4 style={{ color: '#f87171', marginBottom: 6 }}>Areas to Improve</h4>
                  <ul>{(session.report.weaknesses || []).map((x, i) => <li key={i}>{x}</li>)}</ul>
                </div>
              </div>
              {session.report.technical_evaluation && (
                <div style={{ marginBottom: 12 }}>
                  <h4>Technical Evaluation</h4>
                  <p className="muted">{session.report.technical_evaluation}</p>
                </div>
              )}
              {session.report.communication_feedback && (
                <div style={{ marginBottom: 12 }}>
                  <h4>Communication Feedback</h4>
                  <p className="muted">{session.report.communication_feedback}</p>
                </div>
              )}
              {(session.report.recommended_topics || []).length > 0 && (
                <div>
                  <h4 style={{ marginBottom: 8 }}>Recommended Topics to Study</h4>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {session.report.recommended_topics.map((topic, i) => (
                      <span key={i} className="badge badge-blue">{topic}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
