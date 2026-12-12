import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { useDebounced } from '../lib/useDebounce';
import { formatDate, money, parseUtc, statusLabel } from '../lib/format';
import { PageHeader, Card, Badge, Spinner, EmptyState, ErrorBanner, Stat } from '../components/ui';
import { SearchBox } from '../components/ListControls';
import { Icon } from '../components/Icon';

interface Group { label: string; total: number; count: number }

export function OutstandingPage() {
  const [q, setQ] = useState('');
  const debouncedQ = useDebounced(q);
  const { data, loading, error } = useAsync(() => api.invoices.list({ status: 'outstanding', q: debouncedQ || undefined, pageSize: 100 }), [debouncedQ]);

  const items = data?.items ?? [];
  const totalOutstanding = items.reduce((sum, i) => sum + Number(i.balance), 0);
  const overdue = items.filter((i) => i.status === 'overdue');
  const overdueTotal = overdue.reduce((sum, i) => sum + Number(i.balance), 0);

  const groups: Group[] = [];
  const groupMap = new Map<string, Group>();
  for (const inv of items) {
    const key = inv.billingCompany || inv.billingName || 'Unassigned';
    let g = groupMap.get(key);
    if (!g) { g = { label: key, total: 0, count: 0 }; groupMap.set(key, g); groups.push(g); }
    g.total += Number(inv.balance);
    g.count += 1;
  }
  groups.sort((a, b) => b.total - a.total);

  const daysOverdue = (due: string | null): number | null => {
    if (!due) return null;
    const d = parseUtc(due);
    if (!d) return null;
    return Math.floor((Date.now() - d.getTime()) / 86400000);
  };

  return (
    <div>
      <PageHeader title="Outstanding balances" subtitle="Unpaid and partially paid invoices grouped by customer." />
      {data && (
        <div className="stats-grid" style={{ marginBottom: 16 }}>
          <Stat label="Total outstanding" value={money(totalOutstanding.toFixed(2))} hint={`${items.length} invoices with a balance`} tone={totalOutstanding > 0 ? 'warn' : 'success'} />
          <Stat label="Overdue" value={money(overdueTotal.toFixed(2))} hint={`${overdue.length} invoices past due`} tone={overdue.length > 0 ? 'danger' : 'success'} />
          <Stat label="Customers owing" value={groups.length} hint="With an open balance" />
          <Stat label="Partially paid" value={items.filter((i) => i.status === 'partially_paid').length} hint="Some payment received" />
        </div>
      )}

      <div className="grid cols-3" style={{ alignItems: 'start' }}>
        <div style={{ gridColumn: 'span 2' }}>
          <Card title="Open invoices" actions={<SearchBox value={q} onChange={setQ} placeholder="Search invoice or customer" />} padded={false}>
            {error && <div style={{ padding: '0 16px' }}><ErrorBanner message={error} /></div>}
            {loading && !data ? <Spinner /> : items.length === 0 ? (
              <EmptyState title="Nothing outstanding" message="Every issued invoice has been paid in full." />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Invoice</th><th>Customer</th><th>Due</th><th>Status</th><th className="num">Balance</th><th /></tr></thead>
                  <tbody>
                    {items.map((inv) => {
                      const late = daysOverdue(inv.dueDate);
                      return (
                        <tr key={inv.id}>
                          <td><Link className="row-link mono" to={`/invoices/${inv.id}`}>{inv.invoiceNumber}</Link></td>
                          <td className="small">{inv.billingCompany || inv.billingName || '—'}</td>
                          <td className="small nowrap">
                            {formatDate(inv.dueDate)}
                            {late !== null && late > 0 && <div className="danger-text small">{late} day(s) overdue</div>}
                          </td>
                          <td><Badge value={inv.status} label={statusLabel(inv.status)} /></td>
                          <td className="num">{money(inv.balance, inv.currency)}</td>
                          <td className="table-actions"><Link className="btn btn-ghost btn-sm" to={`/invoices/${inv.id}`}>Pay</Link></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
        <Card title="By customer">
          {groups.length === 0 ? <p className="muted small">No outstanding balances.</p> : (
            <div>
              {groups.map((g) => (
                <div key={g.label} className="inline-actions" style={{ justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
                  <div>
                    <div className="small">{g.label}</div>
                    <div className="muted small">{g.count} invoice(s)</div>
                  </div>
                  <strong>{money(g.total.toFixed(2))}</strong>
                </div>
              ))}
            </div>
          )}
          <Link to="/payments" className="btn btn-secondary btn-block" style={{ marginTop: 14 }}><Icon name="payment" size={16} /> View payments</Link>
        </Card>
      </div>
    </div>
  );
}
