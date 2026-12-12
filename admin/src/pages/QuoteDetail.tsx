import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { errorMessage, formatDateTime, humanize, QUOTE_STATUSES, QUOTE_STATUS_LABELS, statusLabel } from '../lib/format';
import { PageHeader, Card, Badge, Spinner, ErrorBanner, DefinitionList, Field, Modal } from '../components/ui';
import { useToast } from '../components/Toast';
import { Icon } from '../components/Icon';

export function QuoteDetailPage() {
  const { id } = useParams();
  const quoteId = Number(id);
  const navigate = useNavigate();
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => api.quotes.get(quoteId), [quoteId]);
  const [status, setStatus] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [note, setNote] = useState('');
  const [activityType, setActivityType] = useState('note');
  const [busy, setBusy] = useState(false);
  const [convertOpen, setConvertOpen] = useState(false);

  if (loading && !data) return <Spinner label="Loading quote…" />;
  if (error && !data) return <div><ErrorBanner message={error} /><Link to="/quotes" className="btn btn-secondary">Back to quotes</Link></div>;
  if (!data) return null;
  const { quote, followUps, customer } = data;
  const currentStatus = status || quote.status;

  const saveStatus = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.quotes.update(quote.id, { status: currentStatus, note: statusNote || undefined });
      toast.success('Quote status updated.');
      setStatusNote('');
      reload();
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };

  const addFollowUp = async (e: FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    setBusy(true);
    try {
      await api.quotes.followUp(quote.id, { activityType, note });
      toast.success('Follow-up recorded.');
      setNote('');
      reload();
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader
        title={quote.reference}
        subtitle={`${quote.origin || '—'} → ${quote.destination || '—'}`}
        actions={<>
          <Badge value={quote.status} label={statusLabel(quote.status)} />
          {!quote.convertedShipmentId && <button type="button" className="btn btn-primary" onClick={() => setConvertOpen(true)}><Icon name="shipment" size={16} /> Convert to shipment</button>}
        </>}
      />

      <div className="grid cols-3" style={{ alignItems: 'start' }}>
        <div style={{ gridColumn: 'span 2' }}>
          <Card title="Request details">
            <DefinitionList
              items={[
                { label: 'Contact', value: `${quote.name}${quote.company ? ` — ${quote.company}` : ''}` },
                { label: 'Email', value: quote.email },
                { label: 'Phone', value: quote.phone || '—' },
                { label: 'Website', value: quote.website || '—' },
                { label: 'Origin', value: quote.origin || '—' },
                { label: 'Destination', value: quote.destination || '—' },
                { label: 'Shipment type', value: quote.shipmentType || '—' },
                { label: 'Source', value: humanize(quote.source) },
                { label: 'Received', value: formatDateTime(quote.createdAt) },
                { label: 'Updated', value: formatDateTime(quote.updatedAt) },
              ]}
            />
            {quote.cargoDetails && <><div className="divider" /><div className="small muted">Cargo details</div><div style={{ whiteSpace: 'pre-wrap' }}>{quote.cargoDetails}</div></>}
            {quote.notes && <><div className="divider" /><div className="small muted">Notes</div><div style={{ whiteSpace: 'pre-wrap' }}>{quote.notes}</div></>}
            {quote.convertedShipmentId && (
              <><div className="divider" /><div className="notice"><span>✓</span><span>Converted to shipment <Link className="mono" to={`/shipments/${quote.convertedShipmentId}`}>{quote.convertedTrackingReference || `#${quote.convertedShipmentId}`}</Link>.</span></div></>
            )}
          </Card>

          <Card title="Follow-ups" subtitle="Log calls, emails and internal notes">
            <form onSubmit={addFollowUp} style={{ marginBottom: 16 }}>
              <div className="inline-actions" style={{ alignItems: 'flex-start' }}>
                <select className="select select-sm" value={activityType} onChange={(e) => setActivityType(e.target.value)} aria-label="Activity type" style={{ width: 130 }}>
                  {['note', 'call', 'email'].map((t) => <option key={t} value={t}>{humanize(t)}</option>)}
                </select>
                <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a follow-up note…" style={{ flex: 1 }} />
                <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !note.trim()}>Add</button>
              </div>
            </form>
            {followUps.length === 0 ? <p className="muted small">No follow-ups recorded yet.</p> : (
              <ul className="timeline">
                {followUps.map((f) => (
                  <li key={f.id} className="timeline-item">
                    <div className="timeline-head"><span className="timeline-title">{humanize(f.activityType)}</span></div>
                    <div className="timeline-meta">{f.createdBy || 'Team'} · {formatDateTime(f.createdAt)}</div>
                    <div className="timeline-detail">{f.note}</div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div>
          <Card title="Update status">
            <form onSubmit={saveStatus}>
              <Field label="Status" htmlFor="q-status"><select id="q-status" className="select" value={currentStatus} onChange={(e) => setStatus(e.target.value)}>{QUOTE_STATUSES.map((s) => <option key={s} value={s}>{QUOTE_STATUS_LABELS[s]}</option>)}</select></Field>
              <Field label="Note" htmlFor="q-note" hint="Optional — recorded as a follow-up."><textarea id="q-note" className="textarea" value={statusNote} onChange={(e) => setStatusNote(e.target.value)} /></Field>
              <button type="submit" className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Saving…' : 'Update status'}</button>
            </form>
          </Card>
          <Card title="Customer">
            {customer ? (
              <DefinitionList items={[
                { label: 'Customer', value: <Link to={`/customers/${customer.id}`}>{customer.name}</Link> },
                { label: 'Company', value: customer.company || '—' },
                { label: 'Email', value: customer.email || '—' },
              ]} />
            ) : <p className="muted small">No customer record linked to this request.</p>}
          </Card>
          <Card title="Actions">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {!quote.convertedShipmentId && <button type="button" className="btn btn-primary" onClick={() => setConvertOpen(true)}><Icon name="shipment" size={16} /> Convert to shipment</button>}
              <a className="btn btn-secondary" href={`mailto:${quote.email}`}><Icon name="email" size={16} /> Email contact</a>
              <Link to="/quotes" className="btn btn-ghost"><Icon name="back" size={16} /> All quotes</Link>
            </div>
          </Card>
        </div>
      </div>

      {convertOpen && (
        <ConvertModal
          quote={quote}
          onClose={() => setConvertOpen(false)}
          onDone={(shipmentId) => { setConvertOpen(false); toast.success('Quote converted to shipment.'); navigate(`/shipments/${shipmentId}`); }}
        />
      )}
    </div>
  );
}

function ConvertModal({ quote, onClose, onDone }: { quote: { id: number; name: string; company: string | null; email: string; origin: string | null; destination: string | null; cargoDetails: string | null }; onClose: () => void; onDone: (shipmentId: number) => void }) {
  const [form, setForm] = useState({
    recipientName: quote.name, recipientCompany: quote.company || '', recipientEmail: quote.email, recipientPhone: '', recipientAddress: '',
    origin: quote.origin || '', destination: quote.destination || '', parcelDescription: quote.cargoDetails || '', parcelType: '', serviceType: '', quantity: '', weightKg: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const res = await api.quotes.convert(quote.id, { ...form, quantity: form.quantity || undefined, weightKg: form.weightKg || undefined });
      onDone(res.shipmentId);
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <Modal open title="Convert quote to shipment" onClose={onClose} size="lg" footer={<><button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" form="convert-form" className="btn btn-primary" disabled={busy}>{busy ? 'Creating…' : 'Create shipment'}</button></>}>
      {error && <ErrorBanner message={error} />}
      <form id="convert-form" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Recipient name" htmlFor="cv-name" required><input id="cv-name" className="input" value={form.recipientName} onChange={set('recipientName')} required /></Field>
          <Field label="Recipient company" htmlFor="cv-company"><input id="cv-company" className="input" value={form.recipientCompany} onChange={set('recipientCompany')} /></Field>
          <Field label="Recipient email" htmlFor="cv-email"><input id="cv-email" className="input" type="email" value={form.recipientEmail} onChange={set('recipientEmail')} /></Field>
          <Field label="Recipient phone" htmlFor="cv-phone"><input id="cv-phone" className="input" value={form.recipientPhone} onChange={set('recipientPhone')} /></Field>
          <div className="span-2"><Field label="Recipient address" htmlFor="cv-address"><input id="cv-address" className="input" value={form.recipientAddress} onChange={set('recipientAddress')} /></Field></div>
          <Field label="Origin" htmlFor="cv-origin" required><input id="cv-origin" className="input" value={form.origin} onChange={set('origin')} required /></Field>
          <Field label="Destination" htmlFor="cv-destination" required><input id="cv-destination" className="input" value={form.destination} onChange={set('destination')} required /></Field>
          <Field label="Parcel type" htmlFor="cv-ptype"><input id="cv-ptype" className="input" value={form.parcelType} onChange={set('parcelType')} /></Field>
          <Field label="Service type" htmlFor="cv-service"><input id="cv-service" className="input" value={form.serviceType} onChange={set('serviceType')} /></Field>
          <Field label="Quantity" htmlFor="cv-qty"><input id="cv-qty" className="input" value={form.quantity} onChange={set('quantity')} /></Field>
          <Field label="Weight (kg)" htmlFor="cv-weight"><input id="cv-weight" className="input" value={form.weightKg} onChange={set('weightKg')} /></Field>
          <div className="span-2"><Field label="Parcel description" htmlFor="cv-desc"><textarea id="cv-desc" className="textarea" value={form.parcelDescription} onChange={set('parcelDescription')} /></Field></div>
        </div>
      </form>
    </Modal>
  );
}
