import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { errorMessage } from '../lib/format';

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={user.mustChangePassword ? '/change-password' : '/dashboard'} replace />;

  const from = (location.state as { from?: string } | null)?.from;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const me = await login(email.trim(), password);
      navigate(me.mustChangePassword ? '/change-password' : from || '/dashboard', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-shell">
      <aside className="auth-aside">
        <div>
          <div className="brand"><div className="brand-mark" aria-hidden="true"><img src="/brand/gtn-mark.svg" alt="" width="42" height="42" /></div><div><div className="brand-name">Global Transport Network</div><div className="brand-sub" style={{ color: '#7f97b8' }}>Operations console</div></div></div>
        </div>
        <div>
          <h2>Every shipment, invoice and customer in one secure workspace.</h2>
          <p>Manage logistics operations end to end — dispatch, tracking, billing, receipts and customer communication.</p>
          <div className="auth-points">
            <div className="auth-point"><span className="dot" /> Live shipment and tracking records</div>
            <div className="auth-point"><span className="dot" /> Invoices, payments and receipts with an audit trail</div>
            <div className="auth-point"><span className="dot" /> Role-aware access for your operations team</div>
          </div>
        </div>
        <p style={{ fontSize: 12, color: '#7f97b8' }}>Authorised staff only. All activity is logged.</p>
      </aside>
      <main className="auth-main">
        <div className="auth-card card">
          <div className="card-body">
            <h1>Sign in</h1>
            <p className="sub">Use your team account to access the operations console.</p>
            {error && <div className="alert alert-error" role="alert">{error}</div>}
            <form onSubmit={submit}>
              <label className="field" htmlFor="email">
                <span className="field-label">Email address</span>
                <input id="email" className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
              </label>
              <label className="field" htmlFor="password">
                <span className="field-label">Password</span>
                <input id="password" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </label>
              <button type="submit" className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
            </form>
            <p className="auth-foot">Forgotten your password? Ask a Super Admin to reset it for you.</p>
          </div>
        </div>
      </main>
    </div>
  );
}
