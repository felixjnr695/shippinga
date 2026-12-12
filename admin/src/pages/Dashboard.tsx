import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { formatDateTime, formatRelative, humanize, money, statusLabel } from '../lib/format';
import { PageHeader, Card, Stat, Badge, Spinner, ErrorBanner, EmptyState } from '../components/ui';
import { DateRangeFilter } from '../components/ListControls';
import { Icon } from '../components/Icon';

export function DashboardPage() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const { data, loading, error } = useAsync(() => api.dashboard.overview({ from: from || undefined, to: to || undefined }), [from, to]);

  return (
    <div>
      <PageHeader
        title="Operations overview"
        subtitle={data ? `Live snapshot generated ${formatDateTime(data.generatedAt)}` : 'Live snapshot of shipments, billing and customer requests.'}
        actions={<Link to="/shipments/new" className="btn btn-primary"><Icon name="add" size={16} /> New shipment</Link>}
      />

      <div className="toolbar">
        <DateRangeFilter from={from} to={to} onFrom={setFrom} onTo={setTo} onClear={() => { setFrom(''); setTo(''); }} />
        <span className="muted small">Date range applies to shipment counts and payments received.</span>
      </div>

      {error && <ErrorBanner message={error} />}
      {loading && !data && <Spinner label="Loading dashboard…" />}

      {data && (
        <>
          <div className="stats-grid">
            <Stat label="Active shipments" value={data.shipments.inTransit} hint={`${data.shipments.total} total open shipments`} tone="info" />
            <Stat label="Outstanding balance" value={money(data.financial.outstandingTotal)} hint={`${data.financial.outstandingInvoiceCount} invoices awaiting payment`} tone={Number(data.financial.outstandingTotal) > 0 ? 'warn' : 'success'} />
            <Stat label="Payments received" value={money(data.financial.paidInRange ?? data.financial.paidTotal)} hint={data.financial.paidInRange !== null ? 'Confirmed in selected range' : 'Confirmed to date'} tone="success" />
            <Stat label="New enquiries" value={data.enquiries.new} hint={`${data.enquiries.total} enquiries total`} tone={data.enquiries.new > 0 ? 'warn' : 'default'} />
          </div>

          <div className="stats-grid mt-3">
            <Stat label="Delivered" value={data.shipments.delivered} hint="Completed shipments" />
            <Stat label="Partially paid" value={data.financial.partiallyPaidCount} hint="Invoices with a balance" />
            <Stat label="Overdue invoices" value={data.financial.overdueCount} hint="Past their due date" tone={data.financial.overdueCount > 0 ? 'danger' : 'default'} />
            <Stat label="New quote requests" value={data.quotes.new} hint={`${data.quotes.total} quotes total`} tone={data.quotes.new > 0 ? 'warn' : 'default'} />
          </div>

          <div className="grid cols-2 mt-3" style={{ marginTop: 18, alignItems: 'start' }}>
            <Card
              title="Recent shipments"
              subtitle="Latest bookings across all routes"
              actions={<Link to="/shipments" className="btn btn-ghost btn-sm">View all <Icon name="chevron" size={14} /></Link>}
              padded={false}
            >
              {data.recentShipments.length === 0 ? (
                <EmptyState title="No shipments yet" message="Create your first shipment to get started." action={<Link to="/shipments/new" className="btn btn-primary btn-sm">Create shipment</Link>} />
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Reference</th><th>Route</th><th>Status</th><th className="num">Created</th></tr></thead>
                    <tbody>
                      {data.recentShipments.map((s) => (
                        <tr key={s.id}>
                          <td><Link className="row-link mono" to={`/shipments/${s.id}`}>{s.trackingReference}</Link></td>
                          <td><span className="small">{s.origin}</span> <span className="muted">→</span> <span className="small">{s.destination}</span></td>
                          <td><Badge value={s.status} label={statusLabel(s.status)} /></td>
                          <td className="num muted small">{formatRelative(s.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card title="Recent tracking movements" subtitle="Latest published and internal events" actions={<Link to="/tracking" className="btn btn-ghost btn-sm">History <Icon name="chevron" size={14} /></Link>}>
              {data.recentMovements.length === 0 ? (
                <EmptyState title="No tracking events" message="Add tracking updates from a shipment page." />
              ) : (
                <ul className="timeline">
                  {data.recentMovements.map((m) => (
                    <li key={m.id} className={`timeline-item ${m.isPublic ? 'is-public' : ''}`}>
                      <div className="timeline-head">
                        <span className="timeline-title">{m.title}</span>
                        <Badge value={m.status} label={statusLabel(m.status)} />
                        {!m.isPublic && <span className="tag">Internal</span>}
                      </div>
                      <div className="timeline-meta">
                        <Link to={`/shipments/${m.shipmentId}`} className="mono">{m.trackingReference}</Link>
                        {m.locationName ? ` · ${m.locationName}` : ''} · {formatRelative(m.eventAt)}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card title="Recent activity" subtitle="Audit trail of the latest actions" actions={<Link to="/activity" className="btn btn-ghost btn-sm">Full log <Icon name="chevron" size={14} /></Link>} padded={false}>
            {data.recentActivity.length === 0 ? (
              <EmptyState title="No activity recorded" />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Entity</th></tr></thead>
                  <tbody>
                    {data.recentActivity.map((a) => (
                      <tr key={a.id}>
                        <td className="muted small nowrap" title={formatDateTime(a.createdAt)}>{formatRelative(a.createdAt)}</td>
                        <td className="small">{a.actorEmail || 'system'}</td>
                        <td><span className="tag">{humanize(a.action)}</span></td>
                        <td className="muted small">{a.entityType ? `${humanize(a.entityType)}${a.entityId ? ` #${a.entityId}` : ''}` : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
