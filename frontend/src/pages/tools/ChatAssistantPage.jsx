import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Copy,
  Edit3,
  History,
  MessageSquarePlus,
  Paperclip,
  RefreshCw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { api, getErrorMessage, streamSSE } from '../../services/api';

export function ChatAssistantPage() {
  const { showToast, t } = useApp();
  const navigate = useNavigate();
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [attachment, setAttachment] = useState(null);
  const [streaming, setStreaming] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [renamingId, setRenamingId] = useState(null);
  const [renameVal, setRenameVal] = useState('');
  const [usage, setUsage] = useState(null);
  const [showMobileHistory, setShowMobileHistory] = useState(false);
  const fileRef = useRef(null);
  const bottomRef = useRef(null);

  const loadUsage = () => {
    api.get('/api/subscriptions/usage').then((r) => setUsage(r.data.chat)).catch(() => {});
  };

  const loadConversations = async () => {
    try {
      const res = await api.get('/api/ai/chat/conversations');
      const list = res.data.conversations || [];
      setConversations(list);
      if (list.length > 0 && !activeId) {
        selectConversation(list[0].id);
      }
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  useEffect(() => {
    loadConversations();
    loadUsage();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  const selectConversation = async (id) => {
    setActiveId(id);
    setShowMobileHistory(false);
    try {
      const res = await api.get(`/api/ai/chat/conversations/${id}`);
      setMessages(res.data.messages || []);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleNewChat = async () => {
    try {
      const res = await api.post('/api/ai/chat/conversations', { title: 'New Conversation' });
      setConversations((prev) => [res.data, ...prev]);
      setActiveId(res.data.id);
      setMessages([]);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleRename = async (id) => {
    if (!renameVal.trim()) return;
    try {
      await api.patch(`/api/ai/chat/conversations/${id}`, { title: renameVal.trim() });
      setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, title: renameVal.trim() } : c)));
      setRenamingId(null);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleDelete = async (id) => {
    try {
      await api.delete(`/api/ai/chat/conversations/${id}`);
      const next = conversations.filter((c) => c.id !== id);
      setConversations(next);
      if (activeId === id) {
        setActiveId(next[0]?.id || null);
        if (next[0]) selectConversation(next[0].id);
        else setMessages([]);
      }
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleCopy = (id, text) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleSend = async (e) => {
    e?.preventDefault();
    if ((!input.trim() && !attachment) || streaming) return;

    let convId = activeId;
    if (!convId) {
      try {
        const res = await api.post('/api/ai/chat/conversations', { title: 'New Conversation' });
        setConversations((prev) => [res.data, ...prev]);
        convId = res.data.id;
        setActiveId(convId);
      } catch (err) {
        showToast(getErrorMessage(err), 'error');
        return;
      }
    }

    const userText = input.trim();
    const attachedFile = attachment;
    setInput('');
    setAttachment(null);
    setStreaming(true);

    const tempUserId = `u_${Date.now()}`;
    const tempAsstId = `a_${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: tempUserId, role: 'user', content: userText || `Attached: ${attachedFile?.name}`, attachment_name: attachedFile?.name },
      { id: tempAsstId, role: 'assistant', content: '' },
    ]);

    const fd = new FormData();
    fd.append('message', userText || 'Please review the attached file.');
    if (attachedFile) fd.append('attachment', attachedFile);

    try {
      await streamSSE(`/api/ai/chat/conversations/${convId}/messages`, {
        body: fd,
        onEvent: (ev) => {
          if (ev.type === 'meta' && ev.conversation_title) {
            setConversations((prev) =>
              prev.map((c) => (c.id === convId ? { ...c, title: ev.conversation_title } : c))
            );
          } else if (ev.type === 'delta') {
            setMessages((prev) =>
              prev.map((m) => (m.id === tempAsstId ? { ...m, content: m.content + ev.text } : m))
            );
          } else if (ev.type === 'done') {
            setMessages((prev) =>
              prev.map((m) => (m.id === tempAsstId ? { ...m, id: ev.assistant_message_id, content: ev.content } : m))
            );
            loadUsage();
          } else if (ev.type === 'error') {
            showToast(ev.message || 'AI error occurred.', 'error');
            setMessages((prev) =>
              prev.map((m) => (m.id === tempAsstId ? { ...m, content: `⚠️ ${ev.message}` } : m))
            );
          }
        },
      });
    } catch (err) {
      showToast(err.message, 'error');
      setMessages((prev) =>
        prev.map((m) => (m.id === tempAsstId ? { ...m, content: `⚠️ ${err.message}` } : m))
      );
    } finally {
      setStreaming(false);
    }
  };

  const handleRegenerate = async () => {
    if (!activeId || streaming || messages.length === 0) return;
    setStreaming(true);
    const tempId = `regen_${Date.now()}`;
    setMessages((prev) => {
      const copy = [...prev];
      if (copy[copy.length - 1]?.role === 'assistant') copy.pop();
      copy.push({ id: tempId, role: 'assistant', content: '' });
      return copy;
    });
    try {
      await streamSSE(`/api/ai/chat/conversations/${activeId}/regenerate`, {
        onEvent: (ev) => {
          if (ev.type === 'delta') {
            setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, content: m.content + ev.text } : m)));
          } else if (ev.type === 'done') {
            setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, id: ev.assistant_message_id, content: ev.content } : m)));
            loadUsage();
          } else if (ev.type === 'error') {
            showToast(ev.message, 'error');
            setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, content: `⚠️ ${ev.message}` } : m)));
          }
        },
      });
    } catch (err) {
      showToast(err.message, 'error');
      setMessages((prev) =>
        prev.map((m) => (m.id === tempId ? { ...m, content: `⚠️ ${err.message}` } : m))
      );
    } finally {
      setStreaming(false);
    }
  };

  return (
    <div>
      <div className="page-header" style={{ marginBottom: 16, alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          <button
            type="button"
            className="auth-icon-btn"
            onClick={() => navigate('/dashboard/tools')}
            title="Back to AI Tools"
            aria-label="Back to AI Tools"
          >
            <ArrowLeft size={18} />
          </button>
          <div style={{ minWidth: 0 }}>
            <h1 className="page-title" style={{ fontSize: 'clamp(1.2rem, 3vw, 1.45rem)', lineHeight: 1.2 }}>
              {t('toolChatTitle')}
            </h1>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm chat-history-toggle"
            onClick={() => setShowMobileHistory((v) => !v)}
          >
            <History size={15} /> {showMobileHistory ? 'Hide Chats' : 'Chats'}
          </button>
          {usage && (
            <span className="badge badge-purple">
              {usage.remaining}/{usage.limit} requests left today
            </span>
          )}
        </div>
      </div>

      <div className="chat-layout">
        {/* Left Conversation Panel */}
        <div className={`card chat-panel chat-sidebar-panel ${showMobileHistory ? 'mobile-visible' : ''}`} style={{ padding: 12 }}>
          <button className="btn btn-primary btn-block btn-sm" onClick={handleNewChat} style={{ marginBottom: 12 }}>
            <MessageSquarePlus size={16} /> New Chat
          </button>
          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {conversations.length === 0 ? (
              <p className="subtle" style={{ textAlign: 'center', marginTop: 20 }}>No conversations yet.</p>
            ) : (
              conversations.map((c) => (
                <div
                  key={c.id}
                  onClick={() => selectConversation(c.id)}
                  style={{
                    padding: '9px 10px',
                    borderRadius: 10,
                    cursor: 'pointer',
                    background: activeId === c.id ? 'var(--gradient-soft)' : 'transparent',
                    border: `1px solid ${activeId === c.id ? 'var(--brand-primary)' : 'transparent'}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                  }}
                >
                  {renamingId === c.id ? (
                    <input
                      className="input"
                      style={{ padding: '3px 6px', fontSize: '0.82rem' }}
                      value={renameVal}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setRenameVal(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleRename(c.id)}
                      onBlur={() => handleRename(c.id)}
                      autoFocus
                    />
                  ) : (
                    <span style={{ fontSize: '0.85rem', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                      {c.title}
                    </span>
                  )}
                  <div style={{ display: 'flex', gap: 2 }} onClick={(e) => e.stopPropagation()}>
                    <button
                      className="btn btn-ghost btn-sm"
                      style={{ padding: 4 }}
                      onClick={() => {
                        setRenamingId(c.id);
                        setRenameVal(c.title);
                      }}
                      title="Rename"
                    >
                      <Edit3 size={13} />
                    </button>
                    <button
                      className="btn btn-ghost btn-sm"
                      style={{ padding: 4, color: '#f87171' }}
                      onClick={() => handleDelete(c.id)}
                      title="Delete"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Main Chat Area */}
        <div className="card chat-panel" style={{ padding: 0 }}>
          <div className="chat-messages">
            {messages.length === 0 ? (
              <div style={{ margin: 'auto', textAlign: 'center', maxWidth: 420 }} className="muted">
                <h3 style={{ marginBottom: 8 }}>Ask anything to learn faster</h3>
                <p className="subtle">
                  Attach PDFs, DOCX, TXT, or images and get live streaming responses powered by Google Gemini.
                </p>
              </div>
            ) : (
              messages.map((m) => (
                <div key={m.id} className={`chat-bubble ${m.role}`}>
                  {m.attachment_name && (
                    <div style={{ fontSize: '0.76rem', opacity: 0.85, marginBottom: 6 }}>
                      📎 {m.attachment_name}
                    </div>
                  )}
                  <div>{m.content || (streaming && m.role === 'assistant' ? 'Thinking...' : '')}</div>
                  {m.role === 'assistant' && m.content && (
                    <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                      <button
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '2px 6px', fontSize: '0.75rem' }}
                        onClick={() => handleCopy(m.id, m.content)}
                      >
                        {copiedId === m.id ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy</>}
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
            <div ref={bottomRef} />
          </div>

          <div style={{ borderTop: '1px solid var(--border)', padding: 14 }}>
            {attachment && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 8 }} className="badge badge-blue">
                📎 {attachment.name}
                <X size={13} style={{ cursor: 'pointer' }} onClick={() => setAttachment(null)} />
              </div>
            )}
            <form onSubmit={handleSend} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                type="file"
                ref={fileRef}
                style={{ display: 'none' }}
                accept=".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp"
                onChange={(e) => setAttachment(e.target.files?.[0] || null)}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => fileRef.current?.click()}
                title="Attach document or image (max 10 MB)"
                style={{ padding: '10px 12px' }}
              >
                <Paperclip size={18} />
              </button>
              <input
                className="input"
                placeholder="Type your message..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={streaming}
              />
              {messages.some((m) => m.role === 'assistant') && !streaming && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleRegenerate}
                  title="Regenerate last response"
                  style={{ padding: '10px 12px' }}
                >
                  <RefreshCw size={16} />
                </button>
              )}
              <button className="btn btn-primary" disabled={streaming || (!input.trim() && !attachment)}>
                {streaming ? <div className="spinner spinner-sm" /> : <Send size={16} />}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
