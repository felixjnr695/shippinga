import { useState } from 'react';
import { api } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { useDebounced } from '../lib/useDebounce';
import { formatDateTime, formatRelative, humanize } from '../lib/format';
import { PageHeader, Card, Badge, Spinner, EmptyState, ErrorBanner, Pagination, Modal } from '../components/ui';
import { SearchBox, StatusFilter, DateRangeFilter } from '../components/ListControls';
import type { EmailLog } from '../lib/types';

const typeOptions = [
  { value: 'invoice', label: 'Invoice' },
  { value: 'receipt', label: 'Receipt' },
  { value: 'payment_instructions', label: 'Payment instructions' },
  { value: 'shipment_notification', label: 'Shipment notification' },
];
const statusOptions = [
  { value: 'sent', label: 'Sent' },
  { value: 'test', label: 'Test (console)' },
  { value: 'failed', label: 'Failed' },
];

export function EmailHistoryPage() {
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [viewing, setViewing] = useState<EmailLog | null>(null);
  const debouncedQ = useDebounced(q);
  const { data, loading, error } = useAsync(
    () => api.emails.list({ q: debouncedQ || undefined, type: type || undefined, status: status || undefined, from: from || undefined, to: to || undefined, page, pageSize }),
    [debouncedQ, type, status, from, to, page, pageSize],
  );

  return (
    <div>
      <PageHeader title="Email history" subtitle="Every message sent through the platform, with delivery status." />
      <Card padded={false}>
        <div style={{ padding: '16px 16px 0' }}>
          <div className="toolbar">
            <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search recipient or subject" />
            <StatusFilter value={type} onChange={(v) => { setType(v); setPage(1); }} options={typeOptions} allLabel="All types" />
            <StatusFilter value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={statusOptions} />
            <DateRangeFilter from={from} to={to} onFrom={(v) => { setFrom(v); setPage(1); }} onTo={(v) => { setTo(v); setPage(1); }} onClear={() => { setFrom(''); setTo(''); setPage(1); }} />
          </div>
        </div>
        {error && <div style={{ padding: '0 16px' }}><ErrorBanner message={error} /></div>}
        {loading && !data ? <Spinner /> : !data || data.items.length === 0 ? (
          <EmptyState title="No emails" message="Emails sent from invoices, receipts and shipments appear here." />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Sent</th><th>To</th><th>Subject</th><th>Type</th><th>Status</th><th>Sent by</th><th /></tr></thead>
                <tbody>
                  {data.items.map((m) => (
                    <tr key={m.id}>
                      <td className="small nowrap" title={formatDateTime(m.createdAt)}>{formatRelative(m.createdAt)}</td>
                      <td className="small">{m.to}</td>
                      <td className="small" style={{ maxWidth: 340, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.subject}</td>
                      <td className="small muted">{humanize(m.messageType)}</td>
                      <td><Badge value={m.status} label={m.status === 'test' ? 'Test' : humanize(m.status)} /></td>
                      <td className="small muted">{m.sentBy || 'System'}</td>
                      <td className="table-actions"><button type="button" className="btn btn-ghost btn-sm" onClick={() => setViewing(m)}>Details</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} />
          </>
        )}
      </Card>
      {viewing && (
        <Modal open title="Email details" onClose={() => setViewing(null)} footer={<button type="button" className="btn btn-secondary" onClick={() => setViewing(null)}>Close</button>}>
          <dl className="definition-list">
            <div><dt>To</dt><dd>{viewing.to}</dd></div>
            <div><dt>Subject</dt><dd>{viewing.subject}</dd></div>
            <div><dt>Type</dt><dd>{humanize(viewing.messageType)}</dd></div>
            <div><dt>Status</dt><dd>{humanize(viewing.status)}</dd></div>
            <div><dt>Provider</dt><dd>{viewing.provider}</dd></div>
            <div><dt>Sent</dt><dd>{formatDateTime(viewing.createdAt)}</dd></div>
            <div><dt>Sent by</dt><dd>{viewing.sentBy || 'System'}</dd></div>
            <div><dt>Related</dt><dd>{viewing.relatedType ? `${humanize(viewing.relatedType)} #${viewing.relatedId}` : '—'}</dd></div>
          </dl>
          {viewing.providerResponse && <><div className="divider" /><div className="small muted">Provider response</div><div className="small mono" style={{ whiteSpace: 'pre-wrap' }}>{viewing.providerResponse}</div></>}
          {viewing.error && <><div className="divider" /><div className="small danger-text">Error: {viewing.error}</div></>}
        </Modal>
      )}
    </div>
  );
}
