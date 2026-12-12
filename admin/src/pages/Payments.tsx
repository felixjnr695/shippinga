import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { useDebounced } from '../lib/useDebounce';
import { errorMessage, formatDate, money } from '../lib/format';
import type { Payment } from '../lib/types';
import { PageHeader, Card, Badge, Spinner, EmptyState, ErrorBanner, Pagination, Modal, Field, Stat } from '../components/ui';
import { SearchBox, StatusFilter, DateRangeFilter } from '../components/ListControls';
import { useToast } from '../components/Toast';
import { Icon } from '../components/Icon';

const statusOptions = [{ value: 'confirmed', label: 'Confirmed' }, { value: 'reversed', label: 'Reversed' }];

export function PaymentsPage() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [reversing, setReversing] = useState<Payment | null>(null);
  const debouncedQ = useDebounced(q);
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(
    () => api.payments.list({ q: debouncedQ || undefined, status: status || undefined, from: from || undefined, to: to || undefined, page, pageSize }),
    [debouncedQ, status, from, to, page, pageSize],
  );

  return (
    <div>
      <PageHeader
        title="Payments"
        subtitle="Recorded receipts against invoices. Reversals are logged and auditable."
        actions={<Link to="/invoices?status=outstanding" className="btn btn-primary"><Icon name="add" size={16} /> Record payment</Link>}
      />
      {data && <div className="stats-grid" style={{ marginBottom: 16 }}><Stat label="Confirmed total (filtered)" value={money(data.confirmedTotal)} hint={`${data.total} payments in view`} tone="success" /></div>}
      <Card padded={false}>
        <div style={{ padding: '16px 16px 0' }}>
          <div className="toolbar">
            <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search invoice, reference or payer" />
            <StatusFilter value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={statusOptions} />
            <DateRangeFilter from={from} to={to} onFrom={(v) => { setFrom(v); setPage(1); }} onTo={(v) => { setTo(v); setPage(1); }} onClear={() => { setFrom(''); setTo(''); setPage(1); }} />
          </div>
        </div>
        {error && <div style={{ padding: '0 16px' }}><ErrorBanner message={error} /></div>}
        {loading && !data ? <Spinner /> : !data || data.items.length === 0 ? (
          <EmptyState title="No payments" message="Payments recorded against invoices will appear here." />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Received</th><th>Invoice</th><th>Shipment</th><th>Reference</th><th>Payer</th><th className="num">Amount</th><th>Status</th><th>Receipt</th><th /></tr></thead>
                <tbody>
                  {data.items.map((p) => (
                    <tr key={p.id}>
                      <td className="small nowrap">{formatDate(p.receivedDate)}</td>
                      <td><Link className="mono small" to={`/invoices/${p.invoiceId}`}>{p.invoiceNumber}</Link></td>
                      <td>{p.shipmentId ? <Link className="mono small" to={`/shipments/${p.shipmentId}`}>{p.trackingReference}</Link> : '—'}</td>
                      <td className="small">{p.referenceNumber || '—'}</td>
                      <td className="small">{p.payerName || '—'}</td>
                      <td className="num">{money(p.amount, p.currency)}</td>
                      <td><Badge value={p.status} label={p.status} /></td>
                      <td>{p.receiptId ? <Link className="small" to={`/receipts/${p.receiptId}`}>{p.receiptNumber}</Link> : '—'}</td>
                      <td className="table-actions">{p.status === 'confirmed' && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReversing(p)}>Reverse</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} />
          </>
        )}
      </Card>
      {reversing && <ReverseModal payment={reversing} onClose={() => setReversing(null)} onDone={() => { setReversing(null); reload(); toast.success('Payment reversed.'); }} />}
    </div>
  );
}

function ReverseModal({ payment, onClose, onDone }: { payment: Payment; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await api.payments.reverse(payment.id, reason); onDone(); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return (
    <Modal open title={`Reverse payment ${payment.referenceNumber || `#${payment.id}`}`} onClose={onClose} footer={<><button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" form="reverse-form" className="btn btn-danger" disabled={busy}>{busy ? 'Reversing…' : 'Reverse payment'}</button></>}>
      <div className="notice mb-3"><span>⚠</span><span>Reversing {money(payment.amount, payment.currency)} will update the invoice balance and is recorded in the audit log.</span></div>
      {error && <ErrorBanner message={error} />}
      <form id="reverse-form" onSubmit={submit}><Field label="Reason" htmlFor="reverse-reason" required><textarea id="reverse-reason" className="textarea" value={reason} onChange={(e) => setReason(e.target.value)} required autoFocus /></Field></form>
    </Modal>
  );
}
