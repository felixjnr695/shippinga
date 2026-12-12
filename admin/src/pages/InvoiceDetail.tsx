import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, apiUrl, ApiError } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { centsToMoney, errorMessage, formatDate, formatDateTime, formatRatePercent, money, statusLabel, today } from '../lib/format';
import type { InvoiceDetail, InvoiceItem } from '../lib/types';
import { PageHeader, Card, Badge, Spinner, ErrorBanner, DefinitionList, Modal, Field, EmptyState } from '../components/ui';
import { useToast } from '../components/Toast';
import { useConfirm } from '../components/Confirm';
import { Icon } from '../components/Icon';

export function InvoiceDetailPage() {
  const { id } = useParams();
  const invoiceId = Number(id);
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, error, reload } = useAsync(() => api.invoices.get(invoiceId), [invoiceId]);
  const [payOpen, setPayOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [issueOpen, setIssueOpen] = useState(false);

  if (loading && !data) return <Spinner label="Loading invoice…" />;
  if (error && !data) return <div><ErrorBanner message={error} /><Link to="/invoices" className="btn btn-secondary">Back to invoices</Link></div>;
  if (!data) return null;
  const { invoice, items, payments, receipts, balanceCents, totalCents, paidCents } = data;

  const voidInvoice = async () => {
    const ok = await confirm({ title: 'Void this invoice?', message: 'The invoice will be marked void and cannot be edited. This action is logged and cannot be undone.', confirmLabel: 'Void invoice', tone: 'danger', requireText: invoice.invoiceNumber });
    if (!ok) return;
    try {
      await api.invoices.void(invoice.id, 'Voided by administrator');
      toast.success('Invoice voided.');
      reload();
    } catch (err) { toast.error(errorMessage(err)); }
  };

  return (
    <div>
      <PageHeader
        title={invoice.invoiceNumber || 'Draft invoice'}
        subtitle={`${invoice.trackingReference || 'Shipment'} · ${invoice.billingName || 'No billing party'}`}
        actions={
          <>
            <a className="btn btn-secondary" href={apiUrl(`/api/invoices/${invoice.id}/pdf`)} target="_blank" rel="noreferrer"><Icon name="download" size={16} /> PDF</a>
            <button type="button" className="btn btn-secondary" onClick={() => setEmailOpen(true)}><Icon name="email" size={16} /> Email</button>
            {invoice.status === 'draft' && <button type="button" className="btn btn-secondary" onClick={() => setEditOpen(true)}>Edit</button>}
            {invoice.status === 'draft' && <button type="button" className="btn btn-primary" onClick={() => setIssueOpen(true)}>Issue invoice</button>}
            {invoice.status !== 'void' && paidCents === 0 && <button type="button" className="btn btn-ghost" onClick={voidInvoice}>Void</button>}
            {(invoice.status === 'issued' || invoice.status === 'partially_paid' || invoice.status === 'overdue') && <button type="button" className="btn btn-primary" onClick={() => setPayOpen(true)}><Icon name="payment" size={16} /> Record payment</button>}
          </>
        }
      />

      <div className="stats-grid" style={{ marginBottom: 18 }}>
        <div className="stat"><div className="stat-label">Invoice total</div><div className="stat-value" style={{ fontSize: 22 }}>{money(invoice.total, invoice.currency)}</div></div>
        <div className="stat" data-tone="success"><div className="stat-label">Paid</div><div className="stat-value" style={{ fontSize: 22 }}>{centsToMoney(paidCents, invoice.currency)}</div></div>
        <div className="stat" data-tone={balanceCents > 0 ? 'warn' : 'success'}><div className="stat-label">Balance due</div><div className="stat-value" style={{ fontSize: 22 }}>{centsToMoney(balanceCents, invoice.currency)}</div></div>
        <div className="stat"><div className="stat-label">Status</div><div style={{ marginTop: 8 }}><Badge value={invoice.status} label={statusLabel(invoice.status)} /></div><div className="stat-hint">Due {formatDate(invoice.dueDate)}</div></div>
      </div>

      <div className="grid cols-3" style={{ alignItems: 'start' }}>
        <div style={{ gridColumn: 'span 2' }}>
          <Card
            title="Invoice lines"
            actions={invoice.status !== 'void' && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setInstructionsOpen(true)}>Send payment instructions</button>}
            padded={false}
          >
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Description</th><th className="num">Qty</th><th className="num">Unit price</th><th className="num">Amount</th></tr></thead>
                <tbody>
                  {items.map((it: InvoiceItem, idx) => (
                    <tr key={it.id ?? idx}>
                      <td>{it.description}</td>
                      <td className="num">{it.quantityDisplay ?? it.quantity}</td>
                      <td className="num">{money(it.unitPrice, invoice.currency)}</td>
                      <td className="num">{money(it.lineTotal ?? String(Number(it.quantity) * Number(it.unitPrice)), invoice.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card-body" style={{ borderTop: '1px solid var(--border)' }}>
              <div style={{ maxWidth: 320, marginLeft: 'auto' }}>
                <Row label="Subtotal" value={money(invoice.subtotal, invoice.currency)} />
                {invoice.discountType !== 'none' && <Row label={invoice.discountType === 'percent' ? `Discount (${formatRatePercent(invoice.discountValue)}%)` : 'Discount'} value={`-${money(invoice.discountAmount, invoice.currency)}`} />}
                {Number(invoice.taxAmount) !== 0 && <Row label={`Tax (${formatRatePercent(invoice.taxRate)}%)`} value={money(invoice.taxAmount, invoice.currency)} />}
                <div className="divider" />
                <Row label="Total" value={money(invoice.total, invoice.currency)} strong />
                <Row label="Amount paid" value={money(invoice.amountPaid, invoice.currency)} />
                <Row label="Balance due" value={money(invoice.balance, invoice.currency)} strong />
              </div>
            </div>
          </Card>

          <Card title="Payments" subtitle="Confirmed and reversed payments applied to this invoice" padded={false}>
            {payments.length === 0 ? <EmptyState title="No payments recorded" message="Record a payment when funds are received." /> : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Date</th><th>Reference</th><th>Payer</th><th className="num">Amount</th><th>Status</th><th>Receipt</th></tr></thead>
                  <tbody>
                    {payments.map((p) => (
                      <tr key={p.id}>
                        <td className="small">{formatDate(p.receivedDate)}</td>
                        <td className="small">{p.referenceNumber || '—'}</td>
                        <td className="small">{p.payerName || '—'}</td>
                        <td className="num">{money(p.amount, p.currency)}</td>
                        <td><Badge value={p.status} label={p.status} /></td>
                        <td>{p.receiptNumber || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title="Receipts">
            {receipts.length === 0 ? <EmptyState title="No receipts" message="A receipt is issued automatically for every confirmed payment." /> : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Receipt</th><th>Verification</th><th className="num">Amount</th><th>Issued</th><th /></tr></thead>
                  <tbody>
                    {receipts.map((r) => (
                      <tr key={r.id}>
                        <td><Link className="mono" to={`/receipts/${r.id}`}>{r.receiptNumber}</Link></td>
                        <td className="mono small muted">{r.verificationRef}</td>
                        <td className="num">{money(r.amount, invoice.currency)}</td>
                        <td className="small">{formatDate(r.issuedAt)}</td>
                        <td className="table-actions"><a className="btn btn-ghost btn-sm" href={apiUrl(`/api/receipts/${r.id}/pdf`)} target="_blank" rel="noreferrer">PDF</a></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <div>
          <Card title="Invoice details">
            <DefinitionList
              items={[
                { label: 'Status', value: <Badge value={invoice.status} label={statusLabel(invoice.status)} /> },
                { label: 'Shipment', value: <Link className="mono" to={`/shipments/${invoice.shipmentId}`}>{invoice.trackingReference || `#${invoice.shipmentId}`}</Link> },
                { label: 'Issue date', value: formatDate(invoice.issueDate) },
                { label: 'Due date', value: formatDate(invoice.dueDate) },
                { label: 'Issued at', value: invoice.issuedAt ? formatDateTime(invoice.issuedAt) : 'Not issued' },
                { label: 'Currency', value: invoice.currency },
              ]}
            />
          </Card>
          <Card title="Billing">
            <DefinitionList
              items={[
                { label: 'Name', value: invoice.billingName || '—' },
                { label: 'Company', value: invoice.billingCompany || '—' },
                { label: 'Email', value: invoice.billingEmail || '—' },
                { label: 'Address', value: invoice.billingAddress || '—' },
              ]}
            />
            {invoice.terms && <><div className="divider" /><div className="small muted">Terms</div><div className="small" style={{ whiteSpace: 'pre-wrap' }}>{invoice.terms}</div></>}
            {invoice.notes && <><div className="divider" /><div className="small muted">Notes</div><div className="small" style={{ whiteSpace: 'pre-wrap' }}>{invoice.notes}</div></>}
            {invoice.voidReason && <><div className="divider" /><div className="small danger-text">Void reason: {invoice.voidReason}</div></>}
          </Card>
          <Card title="Actions">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <a className="btn btn-secondary" href={apiUrl(`/api/invoices/${invoice.id}/pdf`)} target="_blank" rel="noreferrer"><Icon name="download" size={16} /> Download PDF</a>
              <button type="button" className="btn btn-secondary" onClick={() => setEmailOpen(true)}><Icon name="email" size={16} /> Email invoice</button>
              <button type="button" className="btn btn-secondary" onClick={() => setInstructionsOpen(true)}>Send payment instructions</button>
              <Link to="/invoices" className="btn btn-ghost"><Icon name="back" size={16} /> All invoices</Link>
            </div>
          </Card>
        </div>
      </div>

      {payOpen && <PaymentModal detail={data} onClose={() => setPayOpen(false)} onSaved={() => { setPayOpen(false); reload(); toast.success('Payment recorded and receipt issued.'); }} />}
      {emailOpen && <EmailInvoiceModal detail={data} onClose={() => setEmailOpen(false)} onSent={() => { setEmailOpen(false); toast.success('Invoice email sent.'); }} />}
      {instructionsOpen && <InstructionsModal detail={data} onClose={() => setInstructionsOpen(false)} onSent={() => { setInstructionsOpen(false); toast.success('Payment instructions sent.'); }} />}
      {editOpen && <EditInvoiceModal detail={data} onClose={() => setEditOpen(false)} onSaved={() => { setEditOpen(false); reload(); toast.success('Draft invoice updated.'); }} />}
      {issueOpen && <IssueModal detail={data} onClose={() => setIssueOpen(false)} onIssued={() => { setIssueOpen(false); reload(); toast.success('Invoice issued.'); }} />}
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className="kv-inline" style={{ justifyContent: 'space-between', marginTop: 6, fontWeight: strong ? 600 : 400 }}><span className={strong ? '' : 'muted'}>{label}</span><span>{value}</span></div>;
}

function PaymentModal({ detail, onClose, onSaved }: { detail: InvoiceDetail; onClose: () => void; onSaved: () => void }) {
  const { invoice, balanceCents } = detail;
  const [amount, setAmount] = useState((balanceCents / 100).toFixed(2));
  const [receivedDate, setReceivedDate] = useState(today());
  const [referenceNumber, setReferenceNumber] = useState('');
  const [payerName, setPayerName] = useState(invoice.billingCompany || invoice.billingName || '');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(''); setErrors({});
    try {
      await api.payments.create({ invoiceId: invoice.id, amount, receivedDate, referenceNumber, payerName, note, currency: invoice.currency });
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.details) setErrors(err.details);
      setError(errorMessage(err));
    } finally { setBusy(false); }
  };

  return (
    <Modal open title={`Record payment — ${invoice.invoiceNumber}`} onClose={onClose} footer={<><button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" form="payment-form" className="btn btn-primary" disabled={busy}>{busy ? 'Recording…' : 'Record payment'}</button></>}>
      <p className="muted small mb-3">Balance due: <strong>{centsToMoney(balanceCents, invoice.currency)}</strong></p>
      {error && <ErrorBanner message={error} />}
      <form id="payment-form" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Amount" htmlFor="pay-amount" error={errors.amount} required hint={`${invoice.currency} — overpayment is not allowed.`}><input id="pay-amount" className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required /></Field>
          <Field label="Received date" htmlFor="pay-date"><input id="pay-date" className="input" type="date" value={receivedDate} onChange={(e) => setReceivedDate(e.target.value)} /></Field>
          <Field label="Reference number" htmlFor="pay-ref" error={errors.referenceNumber}><input id="pay-ref" className="input" value={referenceNumber} onChange={(e) => setReferenceNumber(e.target.value)} /></Field>
          <Field label="Payer name" htmlFor="pay-payer"><input id="pay-payer" className="input" value={payerName} onChange={(e) => setPayerName(e.target.value)} /></Field>
          <div className="span-2"><Field label="Note" htmlFor="pay-note"><textarea id="pay-note" className="textarea" value={note} onChange={(e) => setNote(e.target.value)} /></Field></div>
        </div>
      </form>
    </Modal>
  );
}

function EmailInvoiceModal({ detail, onClose, onSent }: { detail: InvoiceDetail; onClose: () => void; onSent: () => void }) {
  const { invoice } = detail;
  const [to, setTo] = useState(invoice.billingEmail || '');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await api.emails.sendInvoice(invoice.id, { to: to || undefined, message: message || undefined }); onSent(); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return (
    <Modal open title="Email invoice" onClose={onClose} footer={<><button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" form="email-invoice" className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send invoice'}</button></>}>
      {error && <ErrorBanner message={error} />}
      <form id="email-invoice" onSubmit={submit}>
        <Field label="To" htmlFor="ei-to"><input id="ei-to" className="input" type="email" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Field label="Message" htmlFor="ei-msg" hint="Optional cover note."><textarea id="ei-msg" className="textarea" value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
      </form>
    </Modal>
  );
}

function InstructionsModal({ detail, onClose, onSent }: { detail: InvoiceDetail; onClose: () => void; onSent: () => void }) {
  const { invoice } = detail;
  const [to, setTo] = useState(invoice.billingEmail || '');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await api.emails.sendPaymentInstructions(invoice.id, { to: to || undefined, message: message || undefined }); onSent(); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return (
    <Modal open title="Send payment instructions" onClose={onClose} footer={<><button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" form="instructions-form" className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send instructions'}</button></>}>
      {error && <ErrorBanner message={error} />}
      <form id="instructions-form" onSubmit={submit}>
        <Field label="To" htmlFor="in-to"><input id="in-to" className="input" type="email" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Field label="Message" htmlFor="in-msg" hint="Optional cover note."><textarea id="in-msg" className="textarea" value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
      </form>
    </Modal>
  );
}

function IssueModal({ detail, onClose, onIssued }: { detail: InvoiceDetail; onClose: () => void; onIssued: () => void }) {
  const { invoice } = detail;
  const [issueDate, setIssueDate] = useState(invoice.issueDate || today());
  const [dueDate, setDueDate] = useState(invoice.dueDate || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await api.invoices.issue(invoice.id, { issueDate, dueDate: dueDate || undefined }); onIssued(); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return (
    <Modal open title="Issue invoice" onClose={onClose} footer={<><button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" form="issue-form" className="btn btn-primary" disabled={busy}>{busy ? 'Issuing…' : 'Issue invoice'}</button></>}>
      <div className="notice mb-3"><span>ⓘ</span><span>Once issued, the invoice can no longer be edited. To change it you must void and replace it.</span></div>
      {error && <ErrorBanner message={error} />}
      <form id="issue-form" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Issue date" htmlFor="is-date" required><input id="is-date" className="input" type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} required /></Field>
          <Field label="Due date" htmlFor="is-due"><input id="is-due" className="input" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
        </div>
      </form>
    </Modal>
  );
}

interface EditLine { description: string; quantity: string; unitPrice: string }

function EditInvoiceModal({ detail, onClose, onSaved }: { detail: InvoiceDetail; onClose: () => void; onSaved: () => void }) {
  const { invoice, items } = detail;
  const [lines, setLines] = useState<EditLine[]>(items.map((i) => ({ description: i.description, quantity: i.quantityDisplay ?? i.quantity, unitPrice: i.unitPrice })));
  const [currency, setCurrency] = useState(invoice.currency);
  const [discountType, setDiscountType] = useState(invoice.discountType as 'none' | 'fixed' | 'percent');
  const [discountValue, setDiscountValue] = useState(invoice.discountType === 'percent' ? formatRatePercent(invoice.discountValue) : invoice.discountValue);
  const [taxRate, setTaxRate] = useState(formatRatePercent(invoice.taxRate));
  const [issueDate, setIssueDate] = useState(invoice.issueDate || '');
  const [dueDate, setDueDate] = useState(invoice.dueDate || '');
  const [terms, setTerms] = useState(invoice.terms || '');
  const [notes, setNotes] = useState(invoice.notes || '');
  const [billingName, setBillingName] = useState(invoice.billingName || '');
  const [billingCompany, setBillingCompany] = useState(invoice.billingCompany || '');
  const [billingEmail, setBillingEmail] = useState(invoice.billingEmail || '');
  const [billingAddress, setBillingAddress] = useState(invoice.billingAddress || '');
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const setLine = (idx: number, key: keyof EditLine, value: string) => setLines((l) => l.map((it, i) => (i === idx ? { ...it, [key]: value } : it)));

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(''); setErrors({});
    try {
      await api.invoices.update(invoice.id, {
        currency, items: lines, discountType, discountValue: discountType === 'none' ? 0 : discountValue || 0, taxRate: taxRate || 0,
        issueDate: issueDate || null, dueDate: dueDate || null, terms, notes,
        billingName, billingCompany, billingEmail, billingAddress,
      });
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.details) setErrors(err.details);
      setError(errorMessage(err));
    } finally { setBusy(false); }
  };

  return (
    <Modal open title={`Edit ${invoice.invoiceNumber || 'draft invoice'}`} onClose={onClose} size="lg" footer={<><button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" form="edit-invoice" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button></>}>
      {error && <ErrorBanner message={error} />}
      <form id="edit-invoice" onSubmit={submit}>
        <div className="table-wrap" style={{ marginBottom: 12 }}>
          <table className="table">
            <thead><tr><th>Description</th><th style={{ width: 100 }}>Qty</th><th style={{ width: 130 }}>Unit price</th><th style={{ width: 40 }} /></tr></thead>
            <tbody>
              {lines.map((it, i) => (
                <tr key={i}>
                  <td><input className="input input-sm" value={it.description} onChange={(e) => setLine(i, 'description', e.target.value)} /></td>
                  <td><input className="input input-sm" value={it.quantity} onChange={(e) => setLine(i, 'quantity', e.target.value)} /></td>
                  <td><input className="input input-sm" value={it.unitPrice} onChange={(e) => setLine(i, 'unitPrice', e.target.value)} /></td>
                  <td>{lines.length > 1 && <button type="button" className="icon-btn" aria-label="Remove line" onClick={() => setLines((l) => l.filter((_, idx) => idx !== i))}>×</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button type="button" className="btn btn-secondary btn-sm mb-3" onClick={() => setLines((l) => [...l, { description: '', quantity: '1', unitPrice: '' }])}><Icon name="add" size={14} /> Add line</button>
        <div className="form-grid">
          <Field label="Currency" htmlFor="ei-currency"><input id="ei-currency" className="input" maxLength={3} value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} /></Field>
          <Field label="Tax rate (%)" htmlFor="ei-tax" error={errors.taxRate}><input id="ei-tax" className="input" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} /></Field>
          <Field label="Discount type" htmlFor="ei-dtype"><select id="ei-dtype" className="select" value={discountType} onChange={(e) => setDiscountType(e.target.value as typeof discountType)}><option value="none">None</option><option value="percent">Percentage</option><option value="fixed">Fixed</option></select></Field>
          <Field label="Discount value" htmlFor="ei-dval"><input id="ei-dval" className="input" value={discountValue} disabled={discountType === 'none'} onChange={(e) => setDiscountValue(e.target.value)} /></Field>
          <Field label="Issue date" htmlFor="ei-issue"><input id="ei-issue" className="input" type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} /></Field>
          <Field label="Due date" htmlFor="ei-due"><input id="ei-due" className="input" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
          <Field label="Billing name" htmlFor="ei-bn"><input id="ei-bn" className="input" value={billingName} onChange={(e) => setBillingName(e.target.value)} /></Field>
          <Field label="Billing company" htmlFor="ei-bc"><input id="ei-bc" className="input" value={billingCompany} onChange={(e) => setBillingCompany(e.target.value)} /></Field>
          <Field label="Billing email" htmlFor="ei-be"><input id="ei-be" className="input" value={billingEmail} onChange={(e) => setBillingEmail(e.target.value)} /></Field>
          <Field label="Billing address" htmlFor="ei-ba"><input id="ei-ba" className="input" value={billingAddress} onChange={(e) => setBillingAddress(e.target.value)} /></Field>
          <div className="span-2"><Field label="Terms" htmlFor="ei-terms"><textarea id="ei-terms" className="textarea" value={terms} onChange={(e) => setTerms(e.target.value)} /></Field></div>
          <div className="span-2"><Field label="Notes" htmlFor="ei-notes"><textarea id="ei-notes" className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field></div>
        </div>
      </form>
    </Modal>
  );
}
