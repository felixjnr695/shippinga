import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { useDebounced } from '../lib/useDebounce';
import { errorMessage, formatDateTime, humanize } from '../lib/format';
import type { UserAccount } from '../lib/types';
import { PageHeader, Card, Badge, Spinner, EmptyState, ErrorBanner, Pagination, Modal, Field } from '../components/ui';
import { SearchBox } from '../components/ListControls';
import { useToast } from '../components/Toast';
import { useConfirm } from '../components/Confirm';
import { useAuth } from '../auth/AuthContext';
import { Icon } from '../components/Icon';

export function UsersPage() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<UserAccount | null>(null);
  const [tempPassword, setTempPassword] = useState<{ email: string; password: string } | null>(null);
  const debouncedQ = useDebounced(q);
  const toast = useToast();
  const confirm = useConfirm();
  const { user } = useAuth();
  const { data, loading, error, reload } = useAsync(
    () => api.users.list({ q: debouncedQ || undefined, page, pageSize }),
    [debouncedQ, page, pageSize],
  );

  const resetPassword = async (u: UserAccount) => {
    const ok = await confirm({ title: `Reset password for ${u.name}?`, message: 'A new temporary password will be generated and the user will be required to change it at next sign-in. All their sessions will be revoked.', confirmLabel: 'Reset password' });
    if (!ok) return;
    try {
      const res = await api.users.resetPassword(u.id);
      if (res.temporaryPassword) setTempPassword({ email: u.email, password: res.temporaryPassword });
      else toast.success('Password reset.');
      reload();
    } catch (err) { toast.error(errorMessage(err)); }
  };

  const revoke = async (u: UserAccount) => {
    const ok = await confirm({ title: `Revoke sessions for ${u.name}?`, message: 'The user will be signed out everywhere immediately.', confirmLabel: 'Revoke sessions', tone: 'danger' });
    if (!ok) return;
    try { await api.users.revokeSessions(u.id); toast.success('Sessions revoked.'); } catch (err) { toast.error(errorMessage(err)); }
  };

  const toggleActive = async (u: UserAccount) => {
    const ok = await confirm({ title: u.isActive ? `Deactivate ${u.name}?` : `Reactivate ${u.name}?`, message: u.isActive ? 'They will lose access immediately.' : 'They will be able to sign in again.', confirmLabel: u.isActive ? 'Deactivate' : 'Reactivate', tone: u.isActive ? 'danger' : 'default' });
    if (!ok) return;
    try { await api.users.update(u.id, { isActive: !u.isActive }); toast.success(u.isActive ? 'User deactivated.' : 'User reactivated.'); reload(); }
    catch (err) { toast.error(errorMessage(err)); }
  };

  return (
    <div>
      <PageHeader title="Team and users" subtitle="Manage staff accounts and their access level." actions={<button type="button" className="btn btn-primary" onClick={() => setCreating(true)}><Icon name="add" size={16} /> Add user</button>} />
      <Card padded={false}>
        <div style={{ padding: '16px 16px 0' }}><div className="toolbar"><SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search name or email" /></div></div>
        {error && <div style={{ padding: '0 16px' }}><ErrorBanner message={error} /></div>}
        {loading && !data ? <Spinner /> : !data || data.items.length === 0 ? (
          <EmptyState title="No users found" />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Last sign-in</th><th /></tr></thead>
                <tbody>
                  {data.items.map((u) => (
                    <tr key={u.id}>
                      <td>{u.name}{u.id === user?.id && <span className="tag" style={{ marginLeft: 8 }}>You</span>}</td>
                      <td className="small muted">{u.email}</td>
                      <td><Badge value={u.role === 'super_admin' ? 'active' : 'issued'} label={u.roleName} /></td>
                      <td>
                        <Badge value={u.isActive ? 'active' : 'disabled'} label={u.isActive ? 'Active' : 'Inactive'} />
                        {u.mustChangePassword && <div className="tag" style={{ marginTop: 4 }}>Password change required</div>}
                      </td>
                      <td className="small muted">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Never'}</td>
                      <td className="table-actions">
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(u)}>Edit</button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => resetPassword(u)}>Reset password</button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => revoke(u)}>Revoke sessions</button>
                        {u.id !== user?.id && <button type="button" className="btn btn-ghost btn-sm" onClick={() => toggleActive(u)}>{u.isActive ? 'Deactivate' : 'Reactivate'}</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} />
          </>
        )}
      </Card>
      {creating && <CreateUserModal onClose={() => setCreating(false)} onCreated={(t) => { setCreating(false); reload(); if (t) setTempPassword(t); else toast.success('User created.'); }} />}
      {editing && <EditUserModal user={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); toast.success('User updated.'); }} />}
      {tempPassword && <TempPasswordModal email={tempPassword.email} password={tempPassword.password} onClose={() => setTempPassword(null)} />}
    </div>
  );
}

function CreateUserModal({ onClose, onCreated }: { onClose: () => void; onCreated: (temp: { email: string; password: string } | null) => void }) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<'admin' | 'super_admin'>('admin');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(''); setErrors({});
    try {
      const res = await api.users.create({ email, name, role, password: password || undefined });
      onCreated(res.temporaryPassword ? { email, password: res.temporaryPassword } : null);
    } catch (err) {
      if (err instanceof ApiError && err.details) setErrors(err.details);
      setError(errorMessage(err));
    } finally { setBusy(false); }
  };

  return (
    <Modal open title="Add user" onClose={onClose} footer={<><button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" form="new-user" className="btn btn-primary" disabled={busy}>{busy ? 'Creating…' : 'Create user'}</button></>}>
      {error && <ErrorBanner message={error} />}
      <form id="new-user" onSubmit={submit}>
        <Field label="Full name" htmlFor="u-name" error={errors.name} required><input id="u-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required /></Field>
        <Field label="Email" htmlFor="u-email" error={errors.email} required><input id="u-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
        <Field label="Role" htmlFor="u-role" required><select id="u-role" className="select" value={role} onChange={(e) => setRole(e.target.value as typeof role)}><option value="admin">Admin</option><option value="super_admin">Super Admin</option></select></Field>
        <Field label="Temporary password" htmlFor="u-pass" error={errors.password} hint="Leave blank to generate a secure password. The user must change it at first sign-in."><input id="u-pass" className="input" type="text" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
      </form>
    </Modal>
  );
}

function EditUserModal({ user, onClose, onSaved }: { user: UserAccount; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(user.name);
  const [role, setRole] = useState<'admin' | 'super_admin'>(user.role);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { user: me } = useAuth();
  const isSelf = me?.id === user.id;

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      await api.users.update(user.id, { name, ...(isSelf ? {} : { role }) });
      onSaved();
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <Modal open title={`Edit ${user.name}`} onClose={onClose} footer={<><button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" form="edit-user" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button></>}>
      {error && <ErrorBanner message={error} />}
      <form id="edit-user" onSubmit={submit}>
        <Field label="Full name" htmlFor="eu-name" required><input id="eu-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required /></Field>
        <Field label="Email" htmlFor="eu-email"><input id="eu-email" className="input" value={user.email} disabled /></Field>
        <Field label="Role" htmlFor="eu-role" hint={isSelf ? 'You cannot change your own role.' : undefined}><select id="eu-role" className="select" value={role} onChange={(e) => setRole(e.target.value as typeof role)} disabled={isSelf}><option value="admin">Admin</option><option value="super_admin">Super Admin</option></select></Field>
      </form>
    </Modal>
  );
}

function TempPasswordModal({ email, password, onClose }: { email: string; password: string; onClose: () => void }) {
  const toast = useToast();
  const copy = async () => {
    try { await navigator.clipboard.writeText(password); toast.info('Temporary password copied.'); } catch { toast.error('Could not copy.'); }
  };
  return (
    <Modal open title="Temporary password" onClose={onClose} footer={<button type="button" className="btn btn-primary" onClick={onClose}>Done</button>}>
      <p className="muted">Share this temporary password with <strong>{email}</strong> securely. It will not be shown again.</p>
      <div className="copy-row" style={{ marginTop: 12 }}>
        <code className="mono" style={{ fontSize: 16, padding: '10px 12px', background: 'var(--surface-3)', borderRadius: 8, flex: 1 }}>{password}</code>
        <button type="button" className="btn btn-secondary" onClick={copy}><Icon name="copy" size={16} /> Copy</button>
      </div>
      <p className="small muted mt-3">The user must change this password at their next sign-in.</p>
    </Modal>
  );
}
