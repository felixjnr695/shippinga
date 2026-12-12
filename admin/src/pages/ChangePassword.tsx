import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { PageHeader, Card, Field } from '../components/ui';
import { useToast } from '../components/Toast';
import { errorMessage } from '../lib/format';
import { ApiError } from '../lib/api';

export function ChangePasswordPage() {
  const { user, changePassword } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setFieldErrors({});
    if (newPassword.length < 12) {
      setFieldErrors({ newPassword: 'Use at least 12 characters' });
      return;
    }
    if (newPassword !== confirm) {
      setFieldErrors({ confirm: 'Passwords do not match' });
      return;
    }
    setBusy(true);
    try {
      await changePassword(currentPassword, newPassword);
      toast.success('Your password has been updated.');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.details) setFieldErrors(err.details);
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ maxWidth: 560 }}>
      <PageHeader title="Change password" subtitle="Choose a strong password you do not use elsewhere." />
      {user?.mustChangePassword && (
        <div className="notice mb-3">
          <span>⚠</span>
          <span>You must set a new password before you can use the rest of the console.</span>
        </div>
      )}
      <Card>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        <form onSubmit={submit}>
          <Field label="Current password" htmlFor="current" error={fieldErrors.currentPassword} required>
            <input id="current" className="input" type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
          </Field>
          <Field label="New password" htmlFor="new" error={fieldErrors.newPassword} hint="At least 12 characters." required>
            <input id="new" className="input" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
          </Field>
          <Field label="Confirm new password" htmlFor="confirm" error={fieldErrors.confirm} required>
            <input id="confirm" className="input" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
          </Field>
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Update password'}</button>
            {!user?.mustChangePassword && <button type="button" className="btn btn-secondary" onClick={() => navigate(-1)}>Cancel</button>}
          </div>
        </form>
      </Card>
    </div>
  );
}
