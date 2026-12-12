import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { useDebounced } from '../lib/useDebounce';
import { formatRelative, QUOTE_STATUSES, QUOTE_STATUS_LABELS, statusLabel } from '../lib/format';
import { PageHeader, Card, Badge, Spinner, EmptyState, ErrorBanner, Pagination } from '../components/ui';
import { SearchBox, StatusFilter, DateRangeFilter } from '../components/ListControls';

const options = QUOTE_STATUSES.map((s) => ({ value: s, label: QUOTE_STATUS_LABELS[s] }));

export function QuotesPage() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const debouncedQ = useDebounced(q);
  const { data, loading, error } = useAsync(
    () => api.quotes.list({ q: debouncedQ || undefined, status: status || undefined, from: from || undefined, to: to || undefined, page, pageSize }),
    [debouncedQ, status, from, to, page, pageSize],
  );

  return (
    <div>
      <PageHeader title="Quote requests" subtitle="Website enquiries that need a quotation, follow-up or conversion to a shipment." />
      <Card padded={false}>
        <div style={{ padding: '16px 16px 0' }}>
          <div className="toolbar">
            <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search name, company, route or email" />
            <StatusFilter value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={options} />
            <DateRangeFilter from={from} to={to} onFrom={(v) => { setFrom(v); setPage(1); }} onTo={(v) => { setTo(v); setPage(1); }} onClear={() => { setFrom(''); setTo(''); setPage(1); }} />
          </div>
        </div>
        {error && <div style={{ padding: '0 16px' }}><ErrorBanner message={error} /></div>}
        {loading && !data ? <Spinner /> : !data || data.items.length === 0 ? (
          <EmptyState title="No quote requests" message="Website quote requests will appear here once submitted." />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Reference</th><th>Contact</th><th>Route</th><th>Type</th><th>Status</th><th>Converted</th><th className="num">Received</th></tr></thead>
                <tbody>
                  {data.items.map((qt) => (
                    <tr key={qt.id}>
                      <td><Link className="row-link mono" to={`/quotes/${qt.id}`}>{qt.reference}</Link></td>
                      <td className="small">{qt.name}{qt.company && <div className="muted small">{qt.company}</div>}</td>
                      <td className="small">{qt.origin || '—'} <span className="muted">→</span> {qt.destination || '—'}</td>
                      <td className="small muted">{qt.shipmentType || '—'}</td>
                      <td><Badge value={qt.status} label={statusLabel(qt.status)} /></td>
                      <td>{qt.convertedShipmentId ? <Link className="mono small" to={`/shipments/${qt.convertedShipmentId}`}>{qt.convertedTrackingReference || `#${qt.convertedShipmentId}`}</Link> : <span className="muted small">—</span>}</td>
                      <td className="num muted small nowrap">{formatRelative(qt.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} />
          </>
        )}
      </Card>
    </div>
  );
}
