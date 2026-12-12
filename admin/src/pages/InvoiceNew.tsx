import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { errorMessage, money, today } from '../lib/format';
import { PageHeader, Card, Field, ErrorBanner } from '../components/ui';
import { useToast } from '../components/Toast';
import { Icon } from '../components/Icon';

interface LineItem { description: string; quantity: string; unitPrice: string }

const blankItem: LineItem = { description: '', quantity: '1', unitPrice: '' };

function addDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function InvoiceNewPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const shipments = useAsync(() => api.shipments.list({ pageSize: 100 }), []);
  const settings = useAsync(() => api.settings.get().catch(() => null), []);
  const [shipmentId, setShipmentId] = useState(params.get('shipmentId') || '');
  const [currency, setCurrency] = useState('USD');
  const [items, setItems] = useState<LineItem[]>([{ ...blankItem }]);
  const [discountType, setDiscountType] = useState<'none' | 'fixed' | 'percent'>('none');
  const [discountValue, setDiscountValue] = useState('');
  const [taxRate, setTaxRate] = useState('0');
  const [issueDate, setIssueDate] = useState(today());
  const [dueDate, setDueDate] = useState(addDays(14));
  const [terms, setTerms] = useState('');
  const [notes, setNotes] = useState('');
  const [billingName, setBillingName] = useState('');
  const [billingCompany, setBillingCompany] = useState('');
  const [billingEmail, setBillingEmail] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [loadingShipment, setLoadingShipment] = useState(false);

  const [initialized, setInitialized] = useState(false);
  useEffect(() => {
    if (initialized || !settings.data) return;
    if (settings.data.company.defaultCurrency) setCurrency(settings.data.company.defaultCurrency);
    if (settings.data.company.invoiceTerms) setTerms(settings.data.company.invoiceTerms);
    if (settings.data.settings.default_tax_rate) setTaxRate(settings.data.settings.default_tax_rate);
    setInitialized(true);
  }, [settings.data, initialized]);

  const selectShipment = async (value: string) => {
    setShipmentId(value);
    if (!value) return;
    setLoadingShipment(true);
    try {
      const detail = await api.shipments.get(Number(value));
      const s = detail.shipment;
      setBillingName(s.recipient.name || s.customerName || '');
      setBillingCompany(s.recipient.company || '');
      setBillingEmail(s.recipient.email || '');
      setBillingAddress(s.recipient.address || '');
      setCustomerId(s.customerId ? String(s.customerId) : '');
      if (!terms) setTerms(settings.data?.company?.invoiceTerms || '');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoadingShipment(false);
    }
  };

  const setItem = (index: number, key: keyof LineItem, value: string) => {
    setItems((list) => list.map((it, i) => (i === index ? { ...it, [key]: value } : it)));
  };

  const totals = useMemo(() => {
    const subtotal = items.reduce((sum, it) => sum + (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0), 0);
    let discount = 0;
    if (discountType === 'percent') discount = subtotal * ((Number(discountValue) || 0) / 100);
    if (discountType === 'fixed') discount = Number(discountValue) || 0;
    const taxable = Math.max(0, subtotal - discount);
    const tax = taxable * ((Number(taxRate) || 0) / 100);
    return { subtotal, discount, tax, total: taxable + tax };
  }, [items, discountType, discountValue, taxRate]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setErrors({});
    setBusy(true);
    try {
      const res = await api.invoices.create({
        shipmentId: Number(shipmentId),
        currency,
        items: items.map((it) => ({ description: it.description, quantity: it.quantity, unitPrice: it.unitPrice })),
        discountType,
        discountValue: discountType === 'none' ? 0 : discountValue || 0,
        taxRate: taxRate || 0,
        issueDate: issueDate || null,
        dueDate: dueDate || null,
        terms: terms || undefined,
        notes: notes || undefined,
        billingName: billingName || undefined,
        billingCompany: billingCompany || undefined,
        billingEmail: billingEmail || undefined,
        billingAddress: billingAddress || undefined,
        customerId: customerId ? Number(customerId) : null,
      });
      toast.success(`Draft invoice ${res.invoice.invoiceNumber} created.`);
      navigate(`/invoices/${res.invoice.id}`);
    } catch (err) {
      if (err instanceof ApiError && err.details) setErrors(err.details);
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader title="Create invoice" subtitle="Build a draft invoice from a shipment. Issue it when ready." />
      {error && <ErrorBanner message={error} />}
      <form onSubmit={submit}>
        <Card title="Shipment and billing">
          <div className="form-grid">
            <div className="span-2">
              <Field label="Shipment" htmlFor="shipment" error={errors.shipmentId} required hint={loadingShipment ? 'Loading shipment details…' : 'Billing details are prefilled from the recipient.'}>
                <select id="shipment" className="select" value={shipmentId} onChange={(e) => selectShipment(e.target.value)} required>
                  <option value="">Select a shipment…</option>
                  {(shipments.data?.items ?? []).map((s) => (
                    <option key={s.id} value={s.id}>{s.trackingReference} — {s.origin} → {s.destination}{s.customerName ? ` (${s.customerName})` : ''}</option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Billing name" htmlFor="b-name"><input id="b-name" className="input" value={billingName} onChange={(e) => setBillingName(e.target.value)} /></Field>
            <Field label="Billing company" htmlFor="b-company"><input id="b-company" className="input" value={billingCompany} onChange={(e) => setBillingCompany(e.target.value)} /></Field>
            <Field label="Billing email" htmlFor="b-email"><input id="b-email" className="input" type="email" value={billingEmail} onChange={(e) => setBillingEmail(e.target.value)} /></Field>
            <Field label="Billing address" htmlFor="b-address"><input id="b-address" className="input" value={billingAddress} onChange={(e) => setBillingAddress(e.target.value)} /></Field>
            <Field label="Currency" htmlFor="currency"><input id="currency" className="input" maxLength={3} value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} /></Field>
            <Field label="Linked customer ID" htmlFor="customer" hint="Optional."><input id="customer" className="input" inputMode="numeric" value={customerId} onChange={(e) => setCustomerId(e.target.value)} /></Field>
          </div>
        </Card>

        <Card
          title="Line items"
          actions={<button type="button" className="btn btn-secondary btn-sm" onClick={() => setItems((l) => [...l, { ...blankItem }])}><Icon name="add" size={14} /> Add line</button>}
          padded={false}
        >
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th style={{ minWidth: 240 }}>Description</th><th style={{ width: 110 }}>Qty</th><th style={{ width: 150 }}>Unit price</th><th className="num" style={{ width: 130 }}>Line total</th><th style={{ width: 50 }} /></tr></thead>
              <tbody>
                {items.map((it, i) => (
                  <tr key={i}>
                    <td><input className="input input-sm" value={it.description} onChange={(e) => setItem(i, 'description', e.target.value)} placeholder="Service or goods" aria-label={`Description line ${i + 1}`} /></td>
                    <td><input className="input input-sm" inputMode="decimal" value={it.quantity} onChange={(e) => setItem(i, 'quantity', e.target.value)} aria-label={`Quantity line ${i + 1}`} /></td>
                    <td><input className="input input-sm" inputMode="decimal" value={it.unitPrice} onChange={(e) => setItem(i, 'unitPrice', e.target.value)} aria-label={`Unit price line ${i + 1}`} /></td>
                    <td className="num small">{money((Number(it.quantity) || 0) * (Number(it.unitPrice) || 0), currency)}</td>
                    <td>{items.length > 1 && <button type="button" className="icon-btn" aria-label="Remove line" onClick={() => setItems((l) => l.filter((_, idx) => idx !== i))}>×</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card-body" style={{ borderTop: '1px solid var(--border)' }}>
            <div className="form-grid">
              <Field label="Discount type" htmlFor="discount-type">
                <select id="discount-type" className="select" value={discountType} onChange={(e) => setDiscountType(e.target.value as typeof discountType)}>
                  <option value="none">No discount</option>
                  <option value="percent">Percentage</option>
                  <option value="fixed">Fixed amount</option>
                </select>
              </Field>
              <Field label={`Discount value${discountType === 'percent' ? ' (%)' : ''}`} htmlFor="discount-value">
                <input id="discount-value" className="input" inputMode="decimal" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} disabled={discountType === 'none'} />
              </Field>
              <Field label="Tax rate (%)" htmlFor="tax" error={errors.taxRate}><input id="tax" className="input" inputMode="decimal" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} /></Field>
              <Field label="Issue date" htmlFor="issue"><input id="issue" className="input" type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} /></Field>
              <Field label="Due date" htmlFor="due"><input id="due" className="input" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
            </div>
            <div className="divider" />
            <div style={{ maxWidth: 320, marginLeft: 'auto' }}>
              <div className="kv-inline" style={{ justifyContent: 'space-between' }}><span className="muted">Subtotal</span><span>{money(totals.subtotal, currency)}</span></div>
              <div className="kv-inline" style={{ justifyContent: 'space-between', marginTop: 6 }}><span className="muted">Discount</span><span>-{money(totals.discount, currency)}</span></div>
              <div className="kv-inline" style={{ justifyContent: 'space-between', marginTop: 6 }}><span className="muted">Tax</span><span>{money(totals.tax, currency)}</span></div>
              <div className="divider" />
              <div className="kv-inline" style={{ justifyContent: 'space-between', fontWeight: 600, fontSize: 15 }}><span>Total</span><span>{money(totals.total, currency)}</span></div>
            </div>
          </div>
        </Card>

        <Card title="Terms and notes">
          <Field label="Payment terms" htmlFor="terms"><textarea id="terms" className="textarea" value={terms} onChange={(e) => setTerms(e.target.value)} /></Field>
          <Field label="Internal / invoice notes" htmlFor="notes"><textarea id="notes" className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={busy || !shipmentId}>{busy ? 'Creating…' : 'Create draft invoice'}</button>
            <Link to="/invoices" className="btn btn-secondary">Cancel</Link>
          </div>
        </Card>
      </form>
    </div>
  );
}
