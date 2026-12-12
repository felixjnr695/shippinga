import { useState } from 'react';
import { api } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { useDebounced } from '../lib/useDebounce';
import { formatDateTime, formatRelative, humanize } from '../lib/format';
import type { AuditLog } from '../lib/types';
import { PageHeader, Card, Spinner, EmptyState, ErrorBanner, Pagination, Modal } from '../components/ui';
import { SearchBox, DateRangeFilter } from '../components/ListControls';

export function ActivityLogsPage() {
  const [q, setQ] = useState('');
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState('');
  const [actor, setActor] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(30);
  const [viewing, setViewing] = useState<AuditLog | null>(null);
  const debouncedQ = useDebounced(q);
  const { data, loading, error } = useAsync(
    () => api.audit.list({
      q: debouncedQ || undefined, action: action || undefined, entityType: entityType || undefined,
      actor: actor || undefined, from: from || undefined, to: to || undefined, page, pageSize,
    }),
    [debouncedQ, action, entityType, actor, from, to, page, pageSize],
  );

  return (
    <div>
      <PageHeader title="Activity logs" subtitle="Immutable audit trail of every significant action. Super Admin access only." />
      <Card padded={false}>
        <div style={{ padding: '16px 16px 0' }}>
          <div className="toolbar">
            <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search action, entity or actor" />
            <input className="input input-sm" style={{ width: 170 }} placeholder="Action e.g. invoice_issued" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} aria-label="Filter by action" />
            <input className="input input-sm" style={{ width: 150 }} placeholder="Entity type" value={entityType} onChange={(e) => { setEntityType(e.target.value); setPage(1); }} aria-label="Filter by entity type" />
            <input className="input input-sm" style={{ width: 170 }} placeholder="Actor email" value={actor} onChange={(e) => { setActor(e.target.value); setPage(1); }} aria-label="Filter by actor" />
            <DateRangeFilter from={from} to={to} onFrom={(v) => { setFrom(v); setPage(1); }} onTo={(v) => { setTo(v); setPage(1); }} onClear={() => { setFrom(''); setTo(''); setPage(1); }} />
          </div>
        </div>
        {error && <div style={{ padding: '0 16px' }}><ErrorBanner message={error} /></div>}
        {loading && !data ? <Spinner /> : !data || data.items.length === 0 ? (
          <EmptyState title="No audit entries" message="Recorded actions will appear here." />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Entity</th><th>IP</th><th /></tr></thead>
                <tbody>
                  {data.items.map((a) => (
                    <tr key={a.id}>
                      <td className="small nowrap" title={formatDateTime(a.createdAt)}>{formatRelative(a.createdAt)}</td>
                      <td className="small">{a.actorName || a.actorEmail || 'System'}{a.actorName && a.actorEmail && <div className="muted small">{a.actorEmail}</div>}</td>
                      <td><span className="tag">{humanize(a.action)}</span></td>
                      <td className="small muted">{a.entityType ? `${humanize(a.entityType)}${a.entityId ? ` #${a.entityId}` : ''}` : '—'}</td>
                      <td className="mono small muted">{a.ip || '—'}</td>
                      <td className="table-actions"><button type="button" className="btn btn-ghost btn-sm" onClick={() => setViewing(a)}>Details</button></td>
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
        <Modal open title={humanize(viewing.action)} onClose={() => setViewing(null)} size="lg" footer={<button type="button" className="btn btn-secondary" onClick={() => setViewing(null)}>Close</button>}>
          <dl className="definition-list">
            <div><dt>When</dt><dd>{formatDateTime(viewing.createdAt)}</dd></div>
            <div><dt>Actor</dt><dd>{viewing.actorName || 'System'}{viewing.actorEmail ? ` · ${viewing.actorEmail}` : ''}</dd></div>
            <div><dt>Action</dt><dd>{humanize(viewing.action)}</dd></div>
            <div><dt>Entity</dt><dd>{viewing.entityType ? `${humanize(viewing.entityType)}${viewing.entityId ? ` #${viewing.entityId}` : ''}` : '—'}</dd></div>
            <div><dt>IP address</dt><dd className="mono">{viewing.ip || '—'}</dd></div>
            <div><dt>Entry ID</dt><dd>{viewing.id}</dd></div>
          </dl>
          <div className="divider" />
          <div className="small muted mb-3">Context</div>
          <pre className="mono" style={{ background: 'var(--surface-2)', padding: 14, borderRadius: 8, overflow: 'auto', maxHeight: 320, border: '1px solid var(--border)' }}>{viewing.context ? JSON.stringify(viewing.context, null, 2) : 'No additional context.'}</pre>
        </Modal>
      )}
    </div>
  );
}
