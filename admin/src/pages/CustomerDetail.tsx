import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { errorMessage, formatDate, formatDateTime, humanize, money, statusLabel } from '../lib/format';
import { PageHeader, Card, Badge, Spinner, ErrorBanner, DefinitionList } from '../components/ui';
import { useToast } from '../components/Toast';
import { Icon } from '../components/Icon';
import { CustomerModal } from './Customers';

export function CustomerDetailPage() {
  const { id } = useParams();
  const customerId = Number(id);
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => api.customers.get(customerId), [customerId]);
  const [editOpen, setEditOpen] = useState(false);
  const [note, setNote] = useState('');
  const [activityType, setActivityType] = useState('note');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'shipments' | 'invoices' | 'payments' | 'receipts'>('shipments');

  if (loading && !data) return <Spinner label="Loading customer…" />;
  if (error && !data) return <div><ErrorBanner message={error} /><Link to="/customers" className="btn btn-secondary">Back to customers</Link></div>;
  if (!data) return null;
  const { customer, shipments, invoices, payments, receipts, followUps } = data;
  const outstanding = invoices.reduce((sum, i) => sum + Math.max(0, Number(i.total) - Number(i.amountPaid)), 0);

  const addFollowUp = async (e: FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    setBusy(true);
    try { await api.customers.followUp(customer.id, { activityType, note }); toast.success('Follow-up recorded.'); setNote(''); reload(); }
    catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader
        title={customer.name}
        subtitle={[customer.company, customer.email, [customer.city, customer.country].filter(Boolean).join(', ')].filter(Boolean).join(' · ') || 'Customer record'}
        actions={<>
          <button type="button" className="btn btn-secondary" onClick={() => setEditOpen(true)}>Edit customer</button>
          <Link to={`/invoices/new`} className="btn btn-primary"><Icon name="invoice" size={16} /> New invoice</Link>
        </>}
      />
      <div className="stats-grid" style={{ marginBottom: 18 }}>
        <div className="stat"><div className="stat-label">Shipments</div><div className="stat-value" style={{ fontSize: 22 }}>{shipments.length}</div></div>
        <div className="stat"><div className="stat-label">Invoices</div><div className="stat-value" style={{ fontSize: 22 }}>{invoices.length}</div></div>
        <div className="stat" data-tone={outstanding > 0 ? 'warn' : 'success'}><div className="stat-label">Outstanding</div><div className="stat-value" style={{ fontSize: 22 }}>{money(outstanding.toFixed(2))}</div></div>
        <div className="stat"><div className="stat-label">Receipts issued</div><div className="stat-value" style={{ fontSize: 22 }}>{receipts.length}</div></div>
      </div>

      <div className="grid cols-3" style={{ alignItems: 'start' }}>
        <div style={{ gridColumn: 'span 2' }}>
          <div className="tabs">
            <button type="button" className={`tab ${tab === 'shipments' ? 'active' : ''}`} onClick={() => setTab('shipments')}>Shipments ({shipments.length})</button>
            <button type="button" className={`tab ${tab === 'invoices' ? 'active' : ''}`} onClick={() => setTab('invoices')}>Invoices ({invoices.length})</button>
            <button type="button" className={`tab ${tab === 'payments' ? 'active' : ''}`} onClick={() => setTab('payments')}>Payments ({payments.length})</button>
            <button type="button" className={`tab ${tab === 'receipts' ? 'active' : ''}`} onClick={() => setTab('receipts')}>Receipts ({receipts.length})</button>
          </div>
          <Card padded={false}>
            {tab === 'shipments' && (shipments.length === 0 ? <p className="muted small card-body">No shipments linked to this customer.</p> : (
              <div className="table-wrap"><table className="table">
                <thead><tr><th>Reference</th><th>Route</th><th>Status</th><th className="num">Created</th></tr></thead>
                <tbody>{shipments.map((s) => (
                  <tr key={s.id}><td><Link className="mono" to={`/shipments/${s.id}`}>{s.trackingReference}</Link></td><td className="small">{s.origin} → {s.destination}</td><td><Badge value={s.status} label={statusLabel(s.status)} /></td><td className="num small muted">{formatDate(s.createdAt)}</td></tr>
                ))}</tbody>
              </table></div>
            ))}
            {tab === 'invoices' && (invoices.length === 0 ? <p className="muted small card-body">No invoices for this customer.</p> : (
              <div className="table-wrap"><table className="table">
                <thead><tr><th>Invoice</th><th>Status</th><th className="num">Total</th><th className="num">Paid</th><th>Due</th></tr></thead>
                <tbody>{invoices.map((i) => (
                  <tr key={i.id}><td><Link className="mono" to={`/invoices/${i.id}`}>{i.invoiceNumber}</Link></td><td><Badge value={i.status} label={statusLabel(i.status)} /></td><td className="num">{money(i.total, i.currency)}</td><td className="num muted">{money(i.amountPaid, i.currency)}</td><td className="small muted">{formatDate(i.dueDate)}</td></tr>
                ))}</tbody>
              </table></div>
            ))}
            {tab === 'payments' && (payments.length === 0 ? <p className="muted small card-body">No payments recorded.</p> : (
              <div className="table-wrap"><table className="table">
                <thead><tr><th>Date</th><th>Invoice</th><th className="num">Amount</th><th>Status</th></tr></thead>
                <tbody>{payments.map((p) => (
                  <tr key={p.id}><td className="small">{formatDate(p.receivedDate)}</td><td className="mono small">{p.invoiceNumber}</td><td className="num">{money(p.amount, p.currency)}</td><td><Badge value={p.status} label={p.status} /></td></tr>
                ))}</tbody>
              </table></div>
            ))}
            {tab === 'receipts' && (receipts.length === 0 ? <p className="muted small card-body">No receipts issued.</p> : (
              <div className="table-wrap"><table className="table">
                <thead><tr><th>Receipt</th><th className="num">Amount</th><th>Payment date</th></tr></thead>
                <tbody>{receipts.map((r) => (
                  <tr key={r.id}><td><Link className="mono" to={`/receipts/${r.id}`}>{r.receiptNumber}</Link></td><td className="num">{money(r.amount, r.currency)}</td><td className="small">{formatDate(r.paymentDate)}</td></tr>
                ))}</tbody>
              </table></div>
            ))}
          </Card>

          <Card title="Follow-ups" subtitle="Customer communication history">
            <form onSubmit={addFollowUp} style={{ marginBottom: 16 }}>
              <div className="inline-actions" style={{ alignItems: 'flex-start' }}>
                <select className="select select-sm" value={activityType} onChange={(e) => setActivityType(e.target.value)} aria-label="Activity type" style={{ width: 130 }}>
                  {['note', 'call', 'email'].map((t) => <option key={t} value={t}>{humanize(t)}</option>)}
                </select>
                <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a follow-up note…" style={{ flex: 1 }} />
                <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !note.trim()}>Add</button>
              </div>
            </form>
            {followUps.length === 0 ? <p className="muted small">No follow-ups recorded yet.</p> : (
              <ul className="timeline">
                {followUps.map((f) => (
                  <li key={f.id} className="timeline-item">
                    <div className="timeline-head"><span className="timeline-title">{humanize(f.activityType)}</span></div>
                    <div className="timeline-meta">{f.createdBy || 'Team'} · {formatDateTime(f.createdAt)}</div>
                    <div className="timeline-detail">{f.note}</div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <Card title="Contact details">
          <DefinitionList items={[
            { label: 'Name', value: customer.name },
            { label: 'Company', value: customer.company || '—' },
            { label: 'Email', value: customer.email || '—' },
            { label: 'Phone', value: customer.phone || '—' },
            { label: 'Address', value: customer.address || '—' },
            { label: 'City', value: customer.city || '—' },
            { label: 'Region', value: customer.region || '—' },
            { label: 'Postal code', value: customer.postalCode || '—' },
            { label: 'Country', value: customer.country || '—' },
            { label: 'Added', value: formatDateTime(customer.createdAt) },
          ]} />
          {customer.notes && <><div className="divider" /><div className="small muted">Notes</div><div className="small" style={{ whiteSpace: 'pre-wrap' }}>{customer.notes}</div></>}
        </Card>
      </div>

      {editOpen && <CustomerModal customer={customer} onClose={() => setEditOpen(false)} onSaved={() => { setEditOpen(false); reload(); toast.success('Customer updated.'); }} />}
    </div>
  );
}
