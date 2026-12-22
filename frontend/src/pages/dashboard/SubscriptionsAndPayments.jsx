import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  CreditCard,
  Download,
  Landmark,
  Receipt,
  ShieldAlert,
  Smartphone,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { api, API_BASE_URL, getErrorMessage, tokenStorage } from '../../services/api';

async function downloadReceiptFile(txUid) {
  const token = tokenStorage.getAccess();
  const res = await fetch(`${API_BASE_URL}/api/payments/receipts/${encodeURIComponent(txUid)}/download`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    credentials: 'include',
  });
  if (!res.ok) throw new Error('Receipt download failed.');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `skillora-receipt-${txUid}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

export function SubscriptionPlansPage() {
  const { user, refreshUser, showToast, t } = useApp();
  const [plans, setPlans] = useState([]);
  const [current, setCurrent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [method, setMethod] = useState('upi');
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      const [plansRes, curRes] = await Promise.all([
        api.get('/api/subscriptions/plans'),
        api.get('/api/subscriptions/current'),
      ]);
      setPlans(plansRes.data.plans || []);
      setCurrent(curRes.data);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSelectPlan = (plan) => {
    if (plan.code === 'free') return;
    if (current?.is_paid_active) {
      showToast(
        'Your current subscription is active. You can explore other plans after your current subscription expires.',
        'warning'
      );
      return;
    }
    setResult(null);
    setSelectedPlan(plan);
  };

  const handleSimulatePayment = async (outcome) => {
    if (!selectedPlan) return;
    setProcessing(true);
    try {
      const initRes = await api.post('/api/payments/initiate', {
        plan_code: selectedPlan.code,
        payment_method: method,
        idempotency_key: `ui_${selectedPlan.code}_${Date.now()}`,
      });
      // Brief processing animation for realistic UX
      await new Promise((r) => setTimeout(r, 900));
      const completeRes = await api.post('/api/payments/complete', {
        transaction_uid: initRes.data.transaction_uid,
        outcome,
      });
      setResult(completeRes.data);
      if (outcome === 'success') {
        showToast(`${selectedPlan.name} plan activated (simulated)!`, 'success');
        await refreshUser();
        await load();
      } else {
        showToast('Simulated payment was not completed. No plan was activated.', 'warning');
      }
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setProcessing(false);
    }
  };

  if (loading) {
    return (
      <div className="loading-screen" style={{ minHeight: '45vh' }}>
        <div className="spinner" />
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('navPlans')}</h1>
          <p className="muted" style={{ marginTop: 6, marginBottom: 0 }}>
            Upgrade for higher daily AI quotas. Paid plans remain active for exactly 30 days.
          </p>
        </div>
        <span className="badge badge-amber">
          <ShieldAlert size={13} /> Simulated Checkout Only
        </span>
      </div>

      <div className="alert alert-info">
        <ShieldAlert size={18} style={{ flexShrink: 0 }} />
        <span>{t('simulatedNotice')} No real payment gateway or banking service is connected.</span>
      </div>

      {current?.is_paid_active && (
        <div className="alert alert-warning">
          <span>
            Your current <strong>{current.plan_name}</strong> subscription is active until{' '}
            <strong>{new Date(current.expires_at).toLocaleString()}</strong>. You can explore other plans after your current subscription expires.
          </span>
        </div>
      )}

      <div className="grid-4">
        {plans.map((p) => {
          const isCurrent = current?.plan_code === p.code;
          return (
            <div
              key={p.code}
              className="glass-card card-interactive"
              style={{
                padding: 24,
                display: 'flex',
                flexDirection: 'column',
                borderColor: p.is_recommended ? 'var(--brand-primary)' : isCurrent ? 'var(--success)' : undefined,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <h3 style={{ fontSize: '1.16rem' }}>{p.name}</h3>
                {isCurrent ? (
                  <span className="badge badge-green">Active</span>
                ) : p.is_recommended ? (
                  <span className="badge badge-purple">RECOMMENDED</span>
                ) : null}
              </div>
              <div style={{ marginBottom: 10 }}>
                <span style={{ fontSize: '2.1rem', fontWeight: 800 }}>₹{Math.round(p.price_inr)}</span>
                <span className="subtle"> / 30 days</span>
              </div>
              <p className="subtle" style={{ minHeight: 42, marginBottom: 16 }}>{p.description}</p>
              <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 22px', display: 'flex', flexDirection: 'column', gap: 9, flex: 1 }}>
                {(p.features || []).map((f) => (
                  <li key={f} style={{ display: 'flex', gap: 8, fontSize: '0.86rem' }}>
                    <Check size={15} color="#10b981" style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <button
                className={`btn btn-block ${isCurrent ? 'btn-success' : p.is_recommended ? 'btn-primary' : 'btn-secondary'}`}
                disabled={isCurrent || p.code === 'free'}
                onClick={() => handleSelectPlan(p)}
              >
                {isCurrent ? 'Current Plan' : p.code === 'free' ? 'Default Plan' : `Select ${p.name}`}
              </button>
            </div>
          );
        })}
      </div>

      {/* Simulated Payment Modal */}
      {selectedPlan && (
        <div className="modal-backdrop" onClick={() => !processing && setSelectedPlan(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            {result ? (
              <div style={{ textAlign: 'center', padding: '12px 0' }}>
                {result.status === 'success' ? (
                  <>
                    <CheckCircle2 size={54} color="#10b981" style={{ marginBottom: 14 }} />
                    <h2 style={{ marginBottom: 8 }}>Payment Successful (Simulated)</h2>
                    <p className="muted">Your <strong>{result.plan_name}</strong> plan is now active for 30 days.</p>
                    <div className="card" style={{ textAlign: 'left', margin: '18px 0', fontSize: '0.88rem' }}>
                      <div><strong>Transaction ID:</strong> {result.transaction_uid}</div>
                      <div><strong>Invoice Number:</strong> {result.receipt_number}</div>
                      <div><strong>Amount:</strong> ₹{Number(result.amount_inr).toFixed(2)}</div>
                      <div><strong>Activated:</strong> {new Date(result.activated_at).toLocaleString()}</div>
                      <div><strong>Expires:</strong> {new Date(result.expires_at).toLocaleString()}</div>
                    </div>
                    <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
                      <button
                        className="btn btn-primary"
                        onClick={() => downloadReceiptFile(result.transaction_uid).catch((e) => showToast(e.message, 'error'))}
                      >
                        <Download size={16} /> Download Receipt
                      </button>
                      <button className="btn btn-secondary" onClick={() => setSelectedPlan(null)}>Close</button>
                    </div>
                  </>
                ) : (
                  <>
                    <XCircle size={54} color="#ef4444" style={{ marginBottom: 14 }} />
                    <h2 style={{ marginBottom: 8 }}>Payment {result.status}</h2>
                    <p className="muted">{result.failure_reason}</p>
                    <button className="btn btn-secondary" onClick={() => setSelectedPlan(null)}>Close</button>
                  </>
                )}
              </div>
            ) : (
              <>
                <div className="card-header">
                  <h2>Simulated Checkout</h2>
                  <span className="badge badge-amber">DEMO ONLY</span>
                </div>
                <div className="alert alert-warning" style={{ fontSize: '0.82rem' }}>
                  <span>This is a simulated payment screen. No real money will be charged.</span>
                </div>
                <div className="card" style={{ padding: 14, marginBottom: 18, fontSize: '0.9rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                    <span className="muted">Plan</span>
                    <strong>{selectedPlan.name} ({selectedPlan.duration_days} days)</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                    <span className="muted">Customer</span>
                    <span>{user?.full_name} ({user?.email})</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1.08rem', paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                    <strong>Total Payable</strong>
                    <strong className="gradient-text">₹{Number(selectedPlan.price_inr).toFixed(2)}</strong>
                  </div>
                </div>

                <div className="form-label" style={{ marginBottom: 10 }}>Select Simulated Payment Method</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 20 }}>
                  {[
                    { id: 'upi', label: 'UPI', icon: Smartphone },
                    { id: 'card', label: 'Card', icon: CreditCard },
                    { id: 'net_banking', label: 'Net Banking', icon: Landmark },
                  ].map((m) => {
                    const Icon = m.icon;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setMethod(m.id)}
                        className={`btn ${method === m.id ? 'btn-primary' : 'btn-secondary'}`}
                        style={{ flexDirection: 'column', padding: '14px 8px', gap: 6 }}
                      >
                        <Icon size={20} />
                        <span style={{ fontSize: '0.8rem' }}>{m.label}</span>
                      </button>
                    );
                  })}
                </div>

                {processing ? (
                  <div style={{ textAlign: 'center', padding: 20 }}>
                    <div className="spinner" style={{ margin: '0 auto 12px' }} />
                    <p className="muted" style={{ margin: 0 }}>Processing simulated {method.toUpperCase()} payment...</p>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <button className="btn btn-primary btn-block btn-lg" onClick={() => handleSimulatePayment('success')}>
                      Pay Now ₹{Number(selectedPlan.price_inr).toFixed(2)} (Simulate Success)
                    </button>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <button className="btn btn-danger btn-sm" onClick={() => handleSimulatePayment('failed')}>
                        Simulate Failure
                      </button>
                      <button className="btn btn-secondary btn-sm" onClick={() => handleSimulatePayment('cancelled')}>
                        Cancel Payment
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function PaymentHistoryPage() {
  const { showToast, t } = useApp();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/api/payments/history')
      .then((res) => setData(res.data))
      .catch((err) => showToast(getErrorMessage(err), 'error'))
      .finally(() => setLoading(false));
  }, [showToast]);

  if (loading) {
    return (
      <div className="loading-screen" style={{ minHeight: '45vh' }}>
        <div className="spinner" />
      </div>
    );
  }

  const sub = data?.current_subscription;
  const last = data?.last_payment;
  const txs = data?.transactions || [];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('navPaymentHistory')}</h1>
          <p className="muted" style={{ marginTop: 6, marginBottom: 0 }}>
            All simulated subscription transactions, invoices, and downloadable receipts.
          </p>
        </div>
      </div>

      <div className="grid-4" style={{ marginBottom: 22 }}>
        <div className="card">
          <div className="subtle">Current Subscription</div>
          <div style={{ fontSize: '1.4rem', fontWeight: 800, marginTop: 4 }}>{sub?.plan_name || 'Free'}</div>
          <div className="subtle">₹{Number(sub?.price_inr || 0).toFixed(2)} / month</div>
        </div>
        <div className="card">
          <div className="subtle">Status</div>
          <div style={{ marginTop: 8 }}>
            <span className="badge badge-green">{(sub?.status || 'active').toUpperCase()}</span>
          </div>
        </div>
        <div className="card">
          <div className="subtle">Expiry Date</div>
          <div style={{ fontWeight: 700, marginTop: 8 }}>
            {sub?.expires_at ? new Date(sub.expires_at).toLocaleDateString() : 'No expiry (Free)'}
          </div>
        </div>
        <div className="card">
          <div className="subtle">Last Payment</div>
          <div style={{ fontWeight: 700, marginTop: 8 }}>
            {last ? `₹${Number(last.amount_inr).toFixed(2)} (${last.payment_method.toUpperCase()})` : 'None yet'}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3 className="card-title">Transactions</h3>
          <span className="badge badge-amber">Simulated Records</span>
        </div>
        {txs.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '44px 16px' }} className="muted">
            <Receipt size={34} style={{ opacity: 0.55, marginBottom: 10 }} />
            <h3 style={{ marginBottom: 6 }}>No payment records yet</h3>
            <p className="subtle" style={{ margin: 0 }}>You have not purchased a paid subscription yet.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Transaction ID</th>
                  <th>Invoice</th>
                  <th>Plan</th>
                  <th>Method</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Date</th>
                  <th>Receipt</th>
                </tr>
              </thead>
              <tbody>
                {txs.map((tx) => (
                  <tr key={tx.transaction_uid}>
                    <td style={{ fontFamily: 'monospace', fontSize: '0.82rem' }}>{tx.transaction_uid}</td>
                    <td>{tx.invoice_number || '—'}</td>
                    <td><strong>{tx.plan_name}</strong></td>
                    <td>{tx.payment_method.toUpperCase()}</td>
                    <td>₹{Number(tx.amount_inr).toFixed(2)}</td>
                    <td>
                      <span
                        className={`badge ${
                          tx.status === 'success' ? 'badge-green' : tx.status === 'pending' ? 'badge-amber' : 'badge-red'
                        }`}
                      >
                        {tx.status}
                      </span>
                    </td>
                    <td>{new Date(tx.created_at).toLocaleDateString()}</td>
                    <td>
                      {tx.invoice_number ? (
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => downloadReceiptFile(tx.transaction_uid).catch((e) => showToast(e.message, 'error'))}
                        >
                          <Download size={14} /> Receipt
                        </button>
                      ) : (
                        <span className="subtle">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
