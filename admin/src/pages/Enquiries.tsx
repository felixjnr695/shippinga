import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { useDebounced } from '../lib/useDebounce';
import { ENQUIRY_STATUSES, ENQUIRY_STATUS_LABELS, formatRelative, statusLabel } from '../lib/format';
import { PageHeader, Card, Badge, Spinner, EmptyState, ErrorBanner, Pagination } from '../components/ui';
import { SearchBox, StatusFilter, DateRangeFilter } from '../components/ListControls';

const options = ENQUIRY_STATUSES.map((s) => ({ value: s, label: ENQUIRY_STATUS_LABELS[s] }));

export function EnquiriesPage() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const debouncedQ = useDebounced(q);
  const { data, loading, error } = useAsync(
    () => api.enquiries.list({ q: debouncedQ || undefined, status: status || undefined, from: from || undefined, to: to || undefined, page, pageSize }),
    [debouncedQ, status, from, to, page, pageSize],
  );

  return (
    <div>
      <PageHeader title="Customer enquiries" subtitle="Messages from the website contact form." />
      <Card padded={false}>
        <div style={{ padding: '16px 16px 0' }}>
          <div className="toolbar">
            <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search name, email, topic or message" />
            <StatusFilter value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={options} />
            <DateRangeFilter from={from} to={to} onFrom={(v) => { setFrom(v); setPage(1); }} onTo={(v) => { setTo(v); setPage(1); }} onClear={() => { setFrom(''); setTo(''); setPage(1); }} />
          </div>
        </div>
        {error && <div style={{ padding: '0 16px' }}><ErrorBanner message={error} /></div>}
        {loading && !data ? <Spinner /> : !data || data.items.length === 0 ? (
          <EmptyState title="No enquiries" message="Enquiries submitted through the website will appear here." />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Reference</th><th>Contact</th><th>Topic</th><th>Message</th><th>Status</th><th className="num">Received</th></tr></thead>
                <tbody>
                  {data.items.map((en) => (
                    <tr key={en.id}>
                      <td><Link className="row-link mono" to={`/enquiries/${en.id}`}>{en.reference}</Link></td>
                      <td className="small">{en.name}{en.company && <div className="muted small">{en.company}</div>}<div className="muted small">{en.email}</div></td>
                      <td className="small">{en.topic || '—'}</td>
                      <td className="small muted" style={{ maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{en.message}</td>
                      <td><Badge value={en.status} label={statusLabel(en.status)} /></td>
                      <td className="num muted small nowrap">{formatRelative(en.createdAt)}</td>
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
