import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { useDebounced } from '../lib/useDebounce';
import { formatRelative, SHIPMENT_STATUSES, statusLabel } from '../lib/format';
import { PageHeader, Card, Badge, Spinner, EmptyState, ErrorBanner, Pagination } from '../components/ui';
import { SearchBox, StatusFilter } from '../components/ListControls';
import { Icon } from '../components/Icon';

const options = SHIPMENT_STATUSES.map((s) => ({ value: s, label: statusLabel(s) }));

export function ShipmentsPage() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const debouncedQ = useDebounced(q);

  const { data, loading, error } = useAsync(
    () => api.shipments.list({ q: debouncedQ || undefined, status: status || undefined, includeArchived: includeArchived ? 1 : undefined, page, pageSize }),
    [debouncedQ, status, includeArchived, page, pageSize],
  );

  return (
    <div>
      <PageHeader
        title="Shipments"
        subtitle="Every consignment with its customer, route and live status."
        actions={<Link to="/shipments/new" className="btn btn-primary"><Icon name="add" size={16} /> New shipment</Link>}
      />
      <Card padded={false}>
        <div style={{ padding: '16px 16px 0' }}>
          <div className="toolbar">
            <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search reference, party, route or email" />
            <StatusFilter value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={options} />
            <label className="checkbox" style={{ margin: 0 }}>
              <input type="checkbox" checked={includeArchived} onChange={(e) => { setIncludeArchived(e.target.checked); setPage(1); }} />
              Include archived
            </label>
          </div>
        </div>
        {error && <div style={{ padding: '0 16px' }}><ErrorBanner message={error} /></div>}
        {loading && !data ? <Spinner /> : !data || data.items.length === 0 ? (
          <EmptyState
            title={q || status ? 'No matching shipments' : 'No shipments yet'}
            message={q || status ? 'Try adjusting your search or status filter.' : 'Create the first shipment to begin tracking.'}
            action={<Link to="/shipments/new" className="btn btn-primary btn-sm">Create shipment</Link>}
          />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Reference</th><th>Customer</th><th>Route</th><th>Parcel</th><th>Status</th><th className="num">Created</th><th /></tr>
                </thead>
                <tbody>
                  {data.items.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <Link className="row-link mono" to={`/shipments/${s.id}`}>{s.trackingReference}</Link>
                        {s.archivedAt && <span className="tag" style={{ marginLeft: 8 }}>Archived</span>}
                      </td>
                      <td>
                        <div>{s.customerName || s.recipient.name || '—'}</div>
                        {(s.recipient.company || s.sender.company) && <div className="muted small">{s.recipient.company || s.sender.company}</div>}
                      </td>
                      <td className="small">{s.origin}<span className="muted"> → </span>{s.destination}</td>
                      <td className="small muted">{s.serviceType || s.parcelType || '—'}</td>
                      <td><Badge value={s.status} label={statusLabel(s.status)} /></td>
                      <td className="num muted small nowrap">{formatRelative(s.createdAt)}</td>
                      <td className="table-actions"><Link to={`/shipments/${s.id}`} className="btn btn-ghost btn-sm">View</Link></td>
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
