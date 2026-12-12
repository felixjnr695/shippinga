import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { useDebounced } from '../lib/useDebounce';
import { errorMessage, formatRelative, money } from '../lib/format';
import type { Customer } from '../lib/types';
import { PageHeader, Card, Spinner, EmptyState, ErrorBanner, Pagination, Modal, Field } from '../components/ui';
import { SearchBox } from '../components/ListControls';
import { useToast } from '../components/Toast';
import { Icon } from '../components/Icon';

export function CustomersPage() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [creating, setCreating] = useState(false);
  const debouncedQ = useDebounced(q);
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(
    () => api.customers.list({ q: debouncedQ || undefined, page, pageSize }),
    [debouncedQ, page, pageSize],
  );

  return (
    <div>
      <PageHeader
        title="Customers"
        subtitle="Contacts linked to shipments, invoices and quotes."
        actions={<button type="button" className="btn btn-primary" onClick={() => setCreating(true)}><Icon name="add" size={16} /> New customer</button>}
      />
      <Card padded={false}>
        <div style={{ padding: '16px 16px 0' }}>
          <div className="toolbar"><SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search name, company, email or phone" /></div>
        </div>
        {error && <div style={{ padding: '0 16px' }}><ErrorBanner message={error} /></div>}
        {loading && !data ? <Spinner /> : !data || data.items.length === 0 ? (
          <EmptyState title={q ? 'No matching customers' : 'No customers yet'} message={q ? 'Try a different search term.' : 'Create a customer record to link shipments and invoices.'} action={<button type="button" className="btn btn-primary btn-sm" onClick={() => setCreating(true)}>New customer</button>} />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Customer</th><th>Contact</th><th>Location</th><th className="num">Shipments</th><th className="num">Invoices</th><th className="num">Outstanding</th><th className="num">Added</th></tr></thead>
                <tbody>
                  {data.items.map((c) => (
                    <tr key={c.id}>
                      <td><Link className="row-link" to={`/customers/${c.id}`}>{c.name}</Link>{c.company && <div className="muted small">{c.company}</div>}</td>
                      <td className="small">{c.email || '—'}{c.phone && <div className="muted small">{c.phone}</div>}</td>
                      <td className="small muted">{[c.city, c.country].filter(Boolean).join(', ') || '—'}</td>
                      <td className="num">{c.shipmentCount ?? 0}</td>
                      <td className="num">{c.invoiceCount ?? 0}</td>
                      <td className="num">{Number(c.outstanding ?? 0) > 0 ? money(c.outstanding) : <span className="muted">—</span>}</td>
                      <td className="num muted small nowrap">{formatRelative(c.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} />
          </>
        )}
      </Card>
      {creating && <CustomerModal onClose={() => setCreating(false)} onSaved={() => { setCreating(false); reload(); toast.success('Customer created.'); }} />}
    </div>
  );
}

export function CustomerModal({ customer, onClose, onSaved }: { customer?: Customer; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    name: customer?.name || '', company: customer?.company || '', email: customer?.email || '', phone: customer?.phone || '',
    address: customer?.address || '', city: customer?.city || '', region: customer?.region || '', postalCode: customer?.postalCode || '', country: customer?.country || '', notes: customer?.notes || '',
  });
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(''); setErrors({});
    try {
      if (customer) await api.customers.update(customer.id, form);
      else await api.customers.create(form);
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.details) setErrors(err.details);
      setError(errorMessage(err));
    } finally { setBusy(false); }
  };

  return (
    <Modal open title={customer ? 'Edit customer' : 'New customer'} onClose={onClose} size="lg" footer={<><button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" form="customer-form" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : customer ? 'Save changes' : 'Create customer'}</button></>}>
      {error && <ErrorBanner message={error} />}
      <form id="customer-form" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Name" htmlFor="cu-name" error={errors.name} required><input id="cu-name" className="input" value={form.name} onChange={set('name')} required /></Field>
          <Field label="Company" htmlFor="cu-company"><input id="cu-company" className="input" value={form.company} onChange={set('company')} /></Field>
          <Field label="Email" htmlFor="cu-email" error={errors.email}><input id="cu-email" className="input" type="email" value={form.email} onChange={set('email')} /></Field>
          <Field label="Phone" htmlFor="cu-phone"><input id="cu-phone" className="input" value={form.phone} onChange={set('phone')} /></Field>
          <div className="span-2"><Field label="Address" htmlFor="cu-address"><input id="cu-address" className="input" value={form.address} onChange={set('address')} /></Field></div>
          <Field label="City" htmlFor="cu-city"><input id="cu-city" className="input" value={form.city} onChange={set('city')} /></Field>
          <Field label="Region / state" htmlFor="cu-region"><input id="cu-region" className="input" value={form.region} onChange={set('region')} /></Field>
          <Field label="Postal code" htmlFor="cu-postal"><input id="cu-postal" className="input" value={form.postalCode} onChange={set('postalCode')} /></Field>
          <Field label="Country" htmlFor="cu-country"><input id="cu-country" className="input" value={form.country} onChange={set('country')} /></Field>
          <div className="span-2"><Field label="Notes" htmlFor="cu-notes"><textarea id="cu-notes" className="textarea" value={form.notes} onChange={set('notes')} /></Field></div>
        </div>
      </form>
    </Modal>
  );
}
