import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { useDebounced } from '../lib/useDebounce';
import { formatDate, INVOICE_STATUSES, INVOICE_STATUS_LABELS, money, statusLabel } from '../lib/format';
import { PageHeader, Card, Badge, Spinner, EmptyState, ErrorBanner, Pagination } from '../components/ui';
import { SearchBox, StatusFilter } from '../components/ListControls';
import { Icon } from '../components/Icon';

const options = [
  ...INVOICE_STATUSES.map((s) => ({ value: s, label: INVOICE_STATUS_LABELS[s] })),
  { value: 'outstanding', label: 'Outstanding (unpaid balance)' },
];

export function InvoicesPage() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const debouncedQ = useDebounced(q);
  const { data, loading, error } = useAsync(
    () => api.invoices.list({ q: debouncedQ || undefined, status: status || undefined, page, pageSize }),
    [debouncedQ, status, page, pageSize],
  );

  return (
    <div>
      <PageHeader
        title="Invoices"
        subtitle="Draft, issue and collect against customer invoices."
        actions={<Link to="/invoices/new" className="btn btn-primary"><Icon name="add" size={16} /> New invoice</Link>}
      />
      <Card padded={false}>
        <div style={{ padding: '16px 16px 0' }}>
          <div className="toolbar">
            <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search invoice number, shipment or billing" />
            <StatusFilter value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={options} />
          </div>
        </div>
        {error && <div style={{ padding: '0 16px' }}><ErrorBanner message={error} /></div>}
        {loading && !data ? <Spinner /> : !data || data.items.length === 0 ? (
          <EmptyState title={q || status ? 'No matching invoices' : 'No invoices yet'} message={q || status ? 'Adjust your filters to find an invoice.' : 'Raise an invoice from a shipment to start billing.'} action={<Link to="/invoices/new" className="btn btn-primary btn-sm">Create invoice</Link>} />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Invoice</th><th>Shipment</th><th>Billing to</th><th className="num">Total</th><th className="num">Paid</th><th className="num">Balance</th><th>Status</th><th>Due</th><th /></tr></thead>
                <tbody>
                  {data.items.map((inv) => (
                    <tr key={inv.id}>
                      <td><Link className="row-link mono" to={`/invoices/${inv.id}`}>{inv.invoiceNumber}</Link></td>
                      <td>{inv.shipmentId ? <Link className="mono small" to={`/shipments/${inv.shipmentId}`}>{inv.trackingReference || `#${inv.shipmentId}`}</Link> : '—'}</td>
                      <td className="small">{inv.billingName || '—'}{inv.billingCompany && <div className="muted small">{inv.billingCompany}</div>}</td>
                      <td className="num">{money(inv.total, inv.currency)}</td>
                      <td className="num muted">{money(inv.amountPaid, inv.currency)}</td>
                      <td className="num">{money(inv.balance, inv.currency)}</td>
                      <td><Badge value={inv.status} label={statusLabel(inv.status)} /></td>
                      <td className="small muted nowrap">{formatDate(inv.dueDate)}</td>
                      <td className="table-actions"><Link to={`/invoices/${inv.id}`} className="btn btn-ghost btn-sm">Open</Link></td>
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
