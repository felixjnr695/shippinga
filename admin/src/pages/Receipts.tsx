import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, apiUrl } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { useDebounced } from '../lib/useDebounce';
import { errorMessage, formatDate, money } from '../lib/format';
import type { Receipt } from '../lib/types';
import { PageHeader, Card, Badge, Spinner, EmptyState, ErrorBanner, Pagination, Modal, Field, Stat } from '../components/ui';
import { SearchBox, DateRangeFilter } from '../components/ListControls';
import { useToast } from '../components/Toast';
import { Icon } from '../components/Icon';

export function ReceiptsPage() {
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [emailing, setEmailing] = useState<Receipt | null>(null);
  const debouncedQ = useDebounced(q);
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(
    () => api.receipts.list({ q: debouncedQ || undefined, from: from || undefined, to: to || undefined, page, pageSize }),
    [debouncedQ, from, to, page, pageSize],
  );

  return (
    <div>
      <PageHeader title="Receipts" subtitle="Automatically issued for each confirmed payment." />
      {data && <div className="stats-grid" style={{ marginBottom: 16 }}><Stat label="Total amount (filtered)" value={money(data.totalAmount)} hint={`${data.total} receipts in view`} tone="success" /></div>}
      <Card padded={false}>
        <div style={{ padding: '16px 16px 0' }}>
          <div className="toolbar">
            <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search receipt, invoice or customer" />
            <DateRangeFilter from={from} to={to} onFrom={(v) => { setFrom(v); setPage(1); }} onTo={(v) => { setTo(v); setPage(1); }} onClear={() => { setFrom(''); setTo(''); setPage(1); }} />
          </div>
        </div>
        {error && <div style={{ padding: '0 16px' }}><ErrorBanner message={error} /></div>}
        {loading && !data ? <Spinner /> : !data || data.items.length === 0 ? (
          <EmptyState title="No receipts yet" message="Confirm a payment to generate its receipt automatically." />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Receipt</th><th>Invoice</th><th>Customer</th><th className="num">Amount</th><th>Payment date</th><th>Status</th><th>Verification</th><th /></tr></thead>
                <tbody>
                  {data.items.map((r) => (
                    <tr key={r.id}>
                      <td><Link className="row-link mono" to={`/receipts/${r.id}`}>{r.receiptNumber}</Link></td>
                      <td><Link className="mono small" to={`/invoices/${r.invoiceId}`}>{r.invoiceNumber}</Link></td>
                      <td className="small">{r.customerName || '—'}{r.customerCompany && <div className="muted small">{r.customerCompany}</div>}</td>
                      <td className="num">{money(r.amount, r.currency)}</td>
                      <td className="small nowrap">{formatDate(r.paymentDate)}</td>
                      <td><Badge value={r.paymentStatus} label={r.paymentStatus} /></td>
                      <td className="mono small muted">{r.verificationRef}</td>
                      <td className="table-actions">
                        <a className="btn btn-ghost btn-sm" href={apiUrl(`/api/receipts/${r.id}/pdf`)} target="_blank" rel="noreferrer">PDF</a>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEmailing(r)}>Email</button>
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
      {emailing && <EmailReceiptModal receipt={emailing} onClose={() => setEmailing(null)} onSent={() => { setEmailing(null); reload(); toast.success('Receipt emailed.'); }} />}
    </div>
  );
}

function EmailReceiptModal({ receipt, onClose, onSent }: { receipt: Receipt; onClose: () => void; onSent: () => void }) {
  const [to, setTo] = useState(receipt.customerEmail || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await api.receipts.email(receipt.id, { to: to || undefined }); onSent(); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return (
    <Modal open title={`Email ${receipt.receiptNumber}`} onClose={onClose} footer={<><button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" form="email-receipt" className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send receipt'}</button></>}>
      {error && <ErrorBanner message={error} />}
      <form id="email-receipt" onSubmit={submit}><Field label="To" htmlFor="er-to" hint="Defaults to the billing email on file."><input id="er-to" className="input" type="email" value={to} onChange={(e) => setTo(e.target.value)} /></Field></form>
    </Modal>
  );
}
