import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { useAsync } from '../lib/hooks';
import {
  formatDate, formatDateTime, formatRelative, humanize, money, nowLocalInput, SHIPMENT_STATUSES, statusLabel, errorMessage,
} from '../lib/format';
import type { Shipment, TrackingEvent } from '../lib/types';
import { PageHeader, Card, Badge, Spinner, ErrorBanner, EmptyState, DefinitionList, Modal, Field } from '../components/ui';
import { useToast } from '../components/Toast';
import { useConfirm } from '../components/Confirm';
import { Icon } from '../components/Icon';
import { LocationMap } from '../components/LocationMap';

type Tab = 'timeline' | 'notes' | 'details';

export function ShipmentDetailPage() {
  const { id } = useParams();
  const shipmentId = Number(id);
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, error, reload } = useAsync(() => api.shipments.get(shipmentId), [shipmentId]);
  const [tab, setTab] = useState<Tab>('timeline');
  const [editOpen, setEditOpen] = useState(false);
  const [eventOpen, setEventOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [correcting, setCorrecting] = useState<TrackingEvent | null>(null);

  if (loading && !data) return <Spinner label="Loading shipment…" />;
  if (error && !data) return <div><ErrorBanner message={error} /><Link to="/shipments" className="btn btn-secondary">Back to shipments</Link></div>;
  if (!data) return null;

  const { shipment, events, notes, financials } = data;

  const copyRef = async () => {
    try {
      await navigator.clipboard.writeText(shipment.trackingReference);
      toast.info('Tracking reference copied.');
    } catch {
      toast.error('Could not copy to clipboard.');
    }
  };

  const togglePublish = async (evt: TrackingEvent) => {
    try {
      await api.tracking.publish(evt.id, !evt.isPublic);
      toast.success(evt.isPublic ? 'Event hidden from public tracking.' : 'Event published to public tracking.');
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const archive = async () => {
    const ok = await confirm({ title: shipment.archivedAt ? 'Restore shipment?' : 'Archive shipment?', message: shipment.archivedAt ? 'The shipment will reappear in the active list.' : 'The shipment will be hidden from the active list. This can be undone.', confirmLabel: shipment.archivedAt ? 'Restore' : 'Archive' });
    if (!ok) return;
    try {
      await api.shipments.archive(shipment.id);
      toast.success(shipment.archivedAt ? 'Shipment restored.' : 'Shipment archived.');
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const activeEvents = events.filter((e) => e.isActive);
  const supersededEvents = events.filter((e) => !e.isActive);

  return (
    <div>
      <PageHeader
        title={<span className="copy-row">{shipment.trackingReference} <button type="button" className="icon-btn" onClick={copyRef} title="Copy reference" aria-label="Copy tracking reference"><Icon name="copy" size={16} /></button></span>}
        subtitle={<span>{shipment.origin} → {shipment.destination}{shipment.customerName ? ` · ${shipment.customerName}` : ''}</span>}
        actions={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setEditOpen(true)}>Edit</button>
            <a className="btn btn-secondary" href={api.shipments.trackingDocumentUrl(shipment.id)} target="_blank" rel="noreferrer"><Icon name="download" size={16} /> Tracking document</a>
            <button type="button" className="btn btn-secondary" onClick={() => setEmailOpen(true)}><Icon name="email" size={16} /> Email customer</button>
            <button type="button" className="btn btn-primary" onClick={() => setEventOpen(true)}><Icon name="add" size={16} /> Tracking update</button>
          </>
        }
      />

      <div className="grid cols-3" style={{ alignItems: 'start' }}>
        <div style={{ gridColumn: 'span 2' }}>
          <Card>
            <div className="inline-actions" style={{ justifyContent: 'space-between' }}>
              <div className="inline-actions">
                <Badge value={shipment.status} label={statusLabel(shipment.status)} />
                {shipment.archivedAt && <span className="tag">Archived</span>}
                {shipment.cancelledAt && <span className="tag">Cancelled {shipment.cancelReason ? `— ${shipment.cancelReason}` : ''}</span>}
              </div>
              <div className="inline-actions">
                <button type="button" className="btn btn-ghost btn-sm" onClick={archive}>{shipment.archivedAt ? 'Restore' : 'Archive'}</button>
                {shipment.status !== 'cancelled' && shipment.status !== 'delivered' && (
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => setCancelOpen(true)}>Cancel shipment</button>
                )}
              </div>
            </div>
            <div className="divider" />
            <DefinitionList
              items={[
                { label: 'Sender', value: <PartyLine name={shipment.sender.name} company={shipment.sender.company} email={shipment.sender.email} phone={shipment.sender.phone} /> },
                { label: 'Recipient', value: <PartyLine name={shipment.recipient.name} company={shipment.recipient.company} email={shipment.recipient.email} phone={shipment.recipient.phone} /> },
                { label: 'Route', value: `${shipment.origin} → ${shipment.destination}` },
                { label: 'Service', value: shipment.serviceType || '—' },
                { label: 'Parcel', value: [shipment.parcelType, shipment.quantity ? `${shipment.quantity} unit(s)` : null, shipment.weightKg ? `${shipment.weightKg} kg` : null].filter(Boolean).join(' · ') || '—' },
                { label: 'Created', value: formatDateTime(shipment.createdAt) },
              ]}
            />
          </Card>

          <div className="tabs" style={{ marginTop: 18 }}>
            <button type="button" className={`tab ${tab === 'timeline' ? 'active' : ''}`} onClick={() => setTab('timeline')}>Timeline ({activeEvents.length})</button>
            <button type="button" className={`tab ${tab === 'notes' ? 'active' : ''}`} onClick={() => setTab('notes')}>Notes ({notes.length})</button>
            <button type="button" className={`tab ${tab === 'details' ? 'active' : ''}`} onClick={() => setTab('details')}>Details</button>
          </div>

          {tab === 'timeline' && (
            <Card
              title="Tracking timeline"
              subtitle="Customer-facing events and internal updates. Corrections preserve an audit trail."
              actions={<button type="button" className="btn btn-secondary btn-sm" onClick={() => setEventOpen(true)}><Icon name="add" size={14} /> Add event</button>}
            >
              {activeEvents.length === 0 ? (
                <EmptyState title="No tracking events yet" message="Add the first update to start the timeline." action={<button type="button" className="btn btn-primary btn-sm" onClick={() => setEventOpen(true)}>Add tracking update</button>} />
              ) : (
                <ul className="timeline">
                  {activeEvents.map((evt) => (
                    <li key={evt.id} className={`timeline-item ${evt.isPublic ? 'is-public' : ''}`}>
                      <div className="timeline-head">
                        <span className="timeline-title">{evt.title}</span>
                        <Badge value={evt.status} label={statusLabel(evt.status)} />
                        {evt.isPublic ? <span className="tag">Public</span> : <span className="tag">Internal only</span>}
                      </div>
                      <div className="timeline-meta">
                        {formatDateTime(evt.eventAt)}
                        {evt.locationName ? ` · ${evt.locationName}` : ''}
                        {evt.createdBy ? ` · by ${evt.createdBy}` : ''}
                      </div>
                      {evt.description && <div className="timeline-detail">{evt.description}</div>}
                      {evt.internalNote && <div className="timeline-note">Internal: {evt.internalNote}</div>}
                      {evt.correctionReason && <div className="timeline-note">Correction: {evt.correctionReason}</div>}
                      <div className="inline-actions mt-3">
                        <button type="button" className="link-button small" onClick={() => togglePublish(evt)}>{evt.isPublic ? 'Unpublish' : 'Publish'}</button>
                        <span className="muted small">·</span>
                        <button type="button" className="link-button small" onClick={() => setCorrecting(evt)}>Correct event</button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {supersededEvents.length > 0 && (
                <details style={{ marginTop: 14 }}>
                  <summary className="muted small" style={{ cursor: 'pointer' }}>{supersededEvents.length} superseded event(s) kept for audit</summary>
                  <ul className="timeline" style={{ marginTop: 12, opacity: 0.75 }}>
                    {supersededEvents.map((evt) => (
                      <li key={evt.id} className="timeline-item">
                        <div className="timeline-head"><span className="timeline-title">{evt.title}</span><span className="tag">Superseded</span></div>
                        <div className="timeline-meta">{formatDateTime(evt.eventAt)} · {evt.correctionReason || 'Replaced by a correction'}</div>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </Card>
          )}

          {tab === 'notes' && (
            <Card title="Internal notes" subtitle="Visible to your team only." actions={<button type="button" className="btn btn-secondary btn-sm" onClick={() => setNoteOpen(true)}><Icon name="add" size={14} /> Add note</button>}>
              {notes.length === 0 ? <EmptyState title="No notes yet" message="Use notes to record internal context for this shipment." /> : (
                <div>
                  {notes.map((n) => (
                    <div key={n.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                      <div className="small muted">{n.createdBy || 'Team'} · {formatDateTime(n.createdAt)}</div>
                      <div style={{ marginTop: 4, whiteSpace: 'pre-wrap' }}>{n.note}</div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          {tab === 'details' && (
            <Card title="Shipment details">
              <DefinitionList
                items={[
                  { label: 'Sender address', value: partyAddress(shipment.sender) },
                  { label: 'Recipient address', value: partyAddress(shipment.recipient) },
                  { label: 'Estimated delivery', value: shipment.estimatedDeliveryDate ? formatDate(shipment.estimatedDeliveryDate) : '—' },
                  { label: 'Parcel description', value: <span style={{ whiteSpace: 'pre-wrap' }}>{shipment.parcelDescription || '—'}</span> },
                  { label: 'Dimensions', value: packageDimensions(shipment) },
                  { label: 'Special handling', value: <span style={{ whiteSpace: 'pre-wrap' }}>{shipment.specialHandling || '—'}</span> },
                  { label: 'Customs information', value: <span style={{ whiteSpace: 'pre-wrap' }}>{shipment.customsInfo || '—'}</span> },
                  { label: 'Declared value', value: shipment.declaredValue ? `${shipment.declaredValue}${shipment.declaredValueCurrency ? ` ${shipment.declaredValueCurrency}` : ''}` : '—' },
                  { label: 'Declared value public', value: shipment.showDeclaredValue ? 'Approved for public tracking' : 'Not published' },
                  { label: 'Customer', value: shipment.customerName || '—' },
                  { label: 'Last updated', value: formatDateTime(shipment.updatedAt) },
                  { label: 'Archived', value: shipment.archivedAt ? formatDateTime(shipment.archivedAt) : 'No' },
                  { label: 'Cancelled', value: shipment.cancelledAt ? formatDateTime(shipment.cancelledAt) : 'No' },
                  { label: 'Cancel reason', value: shipment.cancelReason || '—' },
                ]}
              />
            </Card>
          )}
        </div>

        <div>
          <Card title="Billing summary">
            <div className="stat" style={{ boxShadow: 'none', border: 0, padding: 0 }}>
              <div className="stat-label">Outstanding</div>
              <div className="stat-value" style={{ fontSize: 22 }}>{money((financials.outstandingCents / 100).toFixed(2))}</div>
            </div>
            <div className="divider" />
            <div className="kv-inline" style={{ justifyContent: 'space-between' }}>
              <span className="k">Invoiced</span><span>{money((financials.invoiceTotalCents / 100).toFixed(2))}</span>
            </div>
            <div className="kv-inline" style={{ justifyContent: 'space-between', marginTop: 6 }}>
              <span className="k">Paid</span><span>{money((financials.paidTotalCents / 100).toFixed(2))}</span>
            </div>
            <div className="divider" />
            {financials.invoices.length === 0 ? <p className="muted small">No invoices linked yet.</p> : (
              <div>
                {financials.invoices.map((inv) => (
                  <div key={inv.id} className="inline-actions" style={{ justifyContent: 'space-between', padding: '5px 0' }}>
                    <Link to={`/invoices/${inv.id}`} className="mono small">{inv.invoiceNumber}</Link>
                    <span className="inline-actions"><Badge value={inv.status} /><span className="small">{money(inv.total, inv.currency)}</span></span>
                  </div>
                ))}
              </div>
            )}
            <Link to={`/invoices/new?shipmentId=${shipment.id}`} className="btn btn-secondary btn-block" style={{ marginTop: 14 }}><Icon name="invoice" size={16} /> Create invoice</Link>
          </Card>

          <Card title="Quick actions">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setEventOpen(true)}><Icon name="tracking" size={16} /> Add tracking update</button>
              <button type="button" className="btn btn-secondary" onClick={() => setEmailOpen(true)}><Icon name="email" size={16} /> Send email update</button>
              <button type="button" className="btn btn-secondary" onClick={() => setNoteOpen(true)}><Icon name="add" size={16} /> Add internal note</button>
              <Link to="/shipments" className="btn btn-ghost"><Icon name="back" size={16} /> All shipments</Link>
            </div>
          </Card>
        </div>
      </div>

      {editOpen && <EditShipmentModal shipment={shipment} onClose={() => setEditOpen(false)} onSaved={() => { setEditOpen(false); reload(); toast.success('Shipment updated.'); }} />}
      {eventOpen && <EventModal shipment={shipment} onClose={() => setEventOpen(false)} onSaved={() => { setEventOpen(false); reload(); toast.success('Tracking update added.'); }} />}
      {correcting && <CorrectEventModal event={correcting} onClose={() => setCorrecting(null)} onSaved={() => { setCorrecting(null); reload(); toast.success('Event corrected with full audit trail.'); }} />}
      {noteOpen && <NoteModal shipmentId={shipment.id} onClose={() => setNoteOpen(false)} onSaved={() => { setNoteOpen(false); reload(); toast.success('Note added.'); }} />}
      {emailOpen && <EmailModal shipment={shipment} onClose={() => setEmailOpen(false)} onSent={() => { setEmailOpen(false); toast.success('Email sent.'); }} />}
      {cancelOpen && <CancelModal shipment={shipment} onClose={() => setCancelOpen(false)} onCancelled={() => { setCancelOpen(false); reload(); toast.success('Shipment cancelled.'); }} />}
    </div>
  );
}

function PartyLine({ name, company, email, phone }: { name: string | null; company: string | null; email: string | null; phone: string | null }) {
  return (
    <div>
      <div>{name || '—'}</div>
      {company && <div className="muted small">{company}</div>}
      {email && <div className="muted small">{email}</div>}
      {phone && <div className="muted small">{phone}</div>}
    </div>
  );
}

function partyAddress(party: Shipment['sender']): string {
  const region = [party.city, party.region].filter(Boolean).join(', ');
  return [party.address, region, party.postalCode, party.country].filter(Boolean).join(' · ') || '—';
}

function packageDimensions(shipment: Shipment): string {
  const parts = [
    shipment.packageLengthCm ? `${shipment.packageLengthCm} cm L` : null,
    shipment.packageWidthCm ? `${shipment.packageWidthCm} cm W` : null,
    shipment.packageHeightCm ? `${shipment.packageHeightCm} cm H` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(' × ') : '—';
}

function EditShipmentModal({ shipment, onClose, onSaved }: { shipment: Shipment; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    senderName: shipment.sender.name || '', senderCompany: shipment.sender.company || '', senderEmail: shipment.sender.email || '', senderPhone: shipment.sender.phone || '', senderAddress: shipment.sender.address || '',
    senderCity: shipment.sender.city || '', senderRegion: shipment.sender.region || '', senderPostalCode: shipment.sender.postalCode || '', senderCountry: shipment.sender.country || '',
    recipientName: shipment.recipient.name || '', recipientCompany: shipment.recipient.company || '', recipientEmail: shipment.recipient.email || '', recipientPhone: shipment.recipient.phone || '', recipientAddress: shipment.recipient.address || '',
    recipientCity: shipment.recipient.city || '', recipientRegion: shipment.recipient.region || '', recipientPostalCode: shipment.recipient.postalCode || '', recipientCountry: shipment.recipient.country || '',
    origin: shipment.origin, destination: shipment.destination,
    estimatedDeliveryDate: shipment.estimatedDeliveryDate ? shipment.estimatedDeliveryDate.slice(0, 10) : '',
    parcelDescription: shipment.parcelDescription || '', parcelType: shipment.parcelType || '',
    quantity: shipment.quantity === null ? '' : String(shipment.quantity), weightKg: shipment.weightKg || '',
    packageLengthCm: shipment.packageLengthCm || '', packageWidthCm: shipment.packageWidthCm || '', packageHeightCm: shipment.packageHeightCm || '',
    specialHandling: shipment.specialHandling || '', customsInfo: shipment.customsInfo || '',
    declaredValue: shipment.declaredValue || '', declaredValueCurrency: shipment.declaredValueCurrency || '',
    showDeclaredValue: shipment.showDeclaredValue, serviceType: shipment.serviceType || '', status: shipment.status,
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await api.shipments.update(shipment.id, { ...form, quantity: form.quantity === '' ? null : form.quantity, weightKg: form.weightKg === '' ? null : form.weightKg });
      onSaved();
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <Modal open title="Edit shipment" onClose={onClose} size="lg" footer={<><button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" form="edit-shipment" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button></>}>
      {error && <ErrorBanner message={error} />}
      <form id="edit-shipment" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Origin" htmlFor="e-origin" required><input id="e-origin" className="input" value={form.origin} onChange={set('origin')} required /></Field>
          <Field label="Destination" htmlFor="e-destination" required><input id="e-destination" className="input" value={form.destination} onChange={set('destination')} required /></Field>
          <Field label="Estimated delivery date" htmlFor="e-eta"><input id="e-eta" className="input" type="date" value={form.estimatedDeliveryDate} onChange={set('estimatedDeliveryDate')} /></Field>
          <Field label="Status" htmlFor="e-status"><select id="e-status" className="select" value={form.status} onChange={set('status')}>{SHIPMENT_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}</select></Field>
          <Field label="Service type" htmlFor="e-service"><input id="e-service" className="input" value={form.serviceType} onChange={set('serviceType')} /></Field>
          <Field label="Parcel type" htmlFor="e-parcel-type"><input id="e-parcel-type" className="input" value={form.parcelType} onChange={set('parcelType')} /></Field>
          <div className="span-2"><p className="field-label" style={{ marginBottom: 0 }}>Sender</p></div>
          <Field label="Sender name" htmlFor="e-sender"><input id="e-sender" className="input" value={form.senderName} onChange={set('senderName')} /></Field>
          <Field label="Sender company" htmlFor="e-sender-company"><input id="e-sender-company" className="input" value={form.senderCompany} onChange={set('senderCompany')} /></Field>
          <Field label="Sender email" htmlFor="e-sender-email"><input id="e-sender-email" className="input" type="email" value={form.senderEmail} onChange={set('senderEmail')} /></Field>
          <Field label="Sender phone" htmlFor="e-sender-phone"><input id="e-sender-phone" className="input" value={form.senderPhone} onChange={set('senderPhone')} /></Field>
          <div className="span-2"><Field label="Sender address" htmlFor="e-sender-address"><input id="e-sender-address" className="input" value={form.senderAddress} onChange={set('senderAddress')} /></Field></div>
          <Field label="City" htmlFor="e-sender-city"><input id="e-sender-city" className="input" value={form.senderCity} onChange={set('senderCity')} /></Field>
          <Field label="State / region" htmlFor="e-sender-region"><input id="e-sender-region" className="input" value={form.senderRegion} onChange={set('senderRegion')} /></Field>
          <Field label="Postal code" htmlFor="e-sender-postal"><input id="e-sender-postal" className="input" value={form.senderPostalCode} onChange={set('senderPostalCode')} /></Field>
          <Field label="Country" htmlFor="e-sender-country"><input id="e-sender-country" className="input" value={form.senderCountry} onChange={set('senderCountry')} /></Field>
          <div className="span-2"><p className="field-label" style={{ marginBottom: 0 }}>Recipient</p></div>
          <Field label="Recipient name" htmlFor="e-recipient"><input id="e-recipient" className="input" value={form.recipientName} onChange={set('recipientName')} /></Field>
          <Field label="Recipient company" htmlFor="e-recipient-company"><input id="e-recipient-company" className="input" value={form.recipientCompany} onChange={set('recipientCompany')} /></Field>
          <Field label="Recipient email" htmlFor="e-recipient-email"><input id="e-recipient-email" className="input" type="email" value={form.recipientEmail} onChange={set('recipientEmail')} /></Field>
          <Field label="Recipient phone" htmlFor="e-recipient-phone"><input id="e-recipient-phone" className="input" value={form.recipientPhone} onChange={set('recipientPhone')} /></Field>
          <div className="span-2"><Field label="Recipient address" htmlFor="e-recipient-address"><input id="e-recipient-address" className="input" value={form.recipientAddress} onChange={set('recipientAddress')} /></Field></div>
          <Field label="City" htmlFor="e-recipient-city"><input id="e-recipient-city" className="input" value={form.recipientCity} onChange={set('recipientCity')} /></Field>
          <Field label="State / region" htmlFor="e-recipient-region"><input id="e-recipient-region" className="input" value={form.recipientRegion} onChange={set('recipientRegion')} /></Field>
          <Field label="Postal code" htmlFor="e-recipient-postal"><input id="e-recipient-postal" className="input" value={form.recipientPostalCode} onChange={set('recipientPostalCode')} /></Field>
          <Field label="Country" htmlFor="e-recipient-country"><input id="e-recipient-country" className="input" value={form.recipientCountry} onChange={set('recipientCountry')} /></Field>
          <Field label="Quantity" htmlFor="e-qty"><input id="e-qty" className="input" inputMode="numeric" value={form.quantity} onChange={set('quantity')} /></Field>
          <Field label="Weight (kg)" htmlFor="e-weight"><input id="e-weight" className="input" inputMode="decimal" value={form.weightKg} onChange={set('weightKg')} /></Field>
          <Field label="Length (cm)" htmlFor="e-length"><input id="e-length" className="input" inputMode="decimal" value={form.packageLengthCm} onChange={set('packageLengthCm')} /></Field>
          <Field label="Width (cm)" htmlFor="e-width"><input id="e-width" className="input" inputMode="decimal" value={form.packageWidthCm} onChange={set('packageWidthCm')} /></Field>
          <Field label="Height (cm)" htmlFor="e-height"><input id="e-height" className="input" inputMode="decimal" value={form.packageHeightCm} onChange={set('packageHeightCm')} /></Field>
          <div className="span-2"><Field label="Parcel description" htmlFor="e-desc"><textarea id="e-desc" className="textarea" value={form.parcelDescription} onChange={set('parcelDescription')} /></Field></div>
          <div className="span-2"><Field label="Special handling requirements" htmlFor="e-handling"><textarea id="e-handling" className="textarea" value={form.specialHandling} onChange={set('specialHandling')} /></Field></div>
          <div className="span-2"><Field label="Customs information" htmlFor="e-customs"><textarea id="e-customs" className="textarea" value={form.customsInfo} onChange={set('customsInfo')} /></Field></div>
          <Field label="Declared value" htmlFor="e-declared"><input id="e-declared" className="input" inputMode="decimal" value={form.declaredValue} onChange={set('declaredValue')} /></Field>
          <Field label="Currency" htmlFor="e-declared-currency"><input id="e-declared-currency" className="input" maxLength={3} value={form.declaredValueCurrency} onChange={set('declaredValueCurrency')} /></Field>
          <div className="span-2">
            <label className="checkbox">
              <input type="checkbox" checked={form.showDeclaredValue} onChange={(e) => setForm((f) => ({ ...f, showDeclaredValue: e.target.checked }))} />
              Approve customs and declared-value information for public tracking
            </label>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function EventModal({ shipment, onClose, onSaved }: { shipment: Shipment; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    status: shipment.status, title: statusLabel(shipment.status), description: '', eventAt: nowLocalInput(),
    locationName: '', locationAddress: '', latitude: '', longitude: '', isPublic: true, internalNote: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await api.shipments.addEvent(shipment.id, { ...form, latitude: form.latitude || null, longitude: form.longitude || null });
      onSaved();
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <Modal open title="Add tracking update" onClose={onClose} size="lg" footer={<><button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" form="add-event" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Add update'}</button></>}>
      {error && <ErrorBanner message={error} />}
      <form id="add-event" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Status" htmlFor="ev-status" required><select id="ev-status" className="select" value={form.status} onChange={(e) => { const v = e.target.value; setForm((f) => ({ ...f, status: v, title: f.title === statusLabel(f.status) ? statusLabel(v) : f.title })); }}>{SHIPMENT_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}</select></Field>
          <Field label="Event date and time" htmlFor="ev-at" required hint="Stored in UTC."><input id="ev-at" className="input" type="datetime-local" value={form.eventAt} onChange={set('eventAt')} required /></Field>
          <div className="span-2"><Field label="Customer-facing title" htmlFor="ev-title" required><input id="ev-title" className="input" value={form.title} onChange={set('title')} required /></Field></div>
          <div className="span-2"><Field label="Description" htmlFor="ev-desc"><textarea id="ev-desc" className="textarea" value={form.description} onChange={set('description')} placeholder="Shown on the public tracking page if published" /></Field></div>
          <Field label="Location name" htmlFor="ev-loc"><input id="ev-loc" className="input" value={form.locationName} onChange={set('locationName')} placeholder="e.g. London Heathrow" /></Field>
          <Field label="Location address" htmlFor="ev-addr"><input id="ev-addr" className="input" value={form.locationAddress} onChange={set('locationAddress')} /></Field>
          <Field label="Latitude" htmlFor="ev-lat"><input id="ev-lat" className="input" inputMode="decimal" value={form.latitude} onChange={set('latitude')} /></Field>
          <Field label="Longitude" htmlFor="ev-lng"><input id="ev-lng" className="input" inputMode="decimal" value={form.longitude} onChange={set('longitude')} /></Field>
          <div className="span-2">
            <LocationMap latitude={form.latitude} longitude={form.longitude} onChange={(lat, lng) => setForm((f) => ({ ...f, latitude: lat, longitude: lng }))} />
          </div>
          <div className="span-2"><Field label="Internal note" htmlFor="ev-note" hint="Not shown to customers."><textarea id="ev-note" className="textarea" value={form.internalNote} onChange={set('internalNote')} /></Field></div>
        </div>
        <label className="checkbox"><input type="checkbox" checked={form.isPublic} onChange={(e) => setForm((f) => ({ ...f, isPublic: e.target.checked }))} /> Publish this update to the public tracking page</label>
      </form>
    </Modal>
  );
}

function CorrectEventModal({ event, onClose, onSaved }: { event: TrackingEvent; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    status: event.status, title: event.title, description: event.description || '',
    eventAt: event.eventAt ? event.eventAt.replace(' ', 'T').slice(0, 16) : nowLocalInput(),
    locationName: event.locationName || '', locationAddress: event.locationAddress || '',
    latitude: event.latitude === null ? '' : String(event.latitude), longitude: event.longitude === null ? '' : String(event.longitude),
    isPublic: event.isPublic, internalNote: event.internalNote || '', reason: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await api.tracking.correct(event.id, { ...form, latitude: form.latitude || null, longitude: form.longitude || null });
      onSaved();
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <Modal open title="Correct tracking event" onClose={onClose} size="lg" footer={<><button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" form="correct-event" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save correction'}</button></>}>
      <div className="notice mb-3"><span>⚠</span><span>The original event is retained and marked as superseded. The correction and reason are recorded in the audit log.</span></div>
      {error && <ErrorBanner message={error} />}
      <form id="correct-event" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Status" htmlFor="c-status" required><select id="c-status" className="select" value={form.status} onChange={set('status')}>{SHIPMENT_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}</select></Field>
          <Field label="Event date and time" htmlFor="c-at" required><input id="c-at" className="input" type="datetime-local" value={form.eventAt} onChange={set('eventAt')} required /></Field>
          <div className="span-2"><Field label="Title" htmlFor="c-title" required><input id="c-title" className="input" value={form.title} onChange={set('title')} required /></Field></div>
          <div className="span-2"><Field label="Description" htmlFor="c-desc"><textarea id="c-desc" className="textarea" value={form.description} onChange={set('description')} /></Field></div>
          <Field label="Location name" htmlFor="c-loc"><input id="c-loc" className="input" value={form.locationName} onChange={set('locationName')} /></Field>
          <Field label="Location address" htmlFor="c-addr"><input id="c-addr" className="input" value={form.locationAddress} onChange={set('locationAddress')} /></Field>
          <Field label="Latitude" htmlFor="c-lat"><input id="c-lat" className="input" value={form.latitude} onChange={set('latitude')} /></Field>
          <Field label="Longitude" htmlFor="c-lng"><input id="c-lng" className="input" value={form.longitude} onChange={set('longitude')} /></Field>
          <div className="span-2"><Field label="Correction reason" htmlFor="c-reason" required hint="Required for the audit trail."><input id="c-reason" className="input" value={form.reason} onChange={set('reason')} required /></Field></div>
          <div className="span-2"><Field label="Internal note" htmlFor="c-note"><textarea id="c-note" className="textarea" value={form.internalNote} onChange={set('internalNote')} /></Field></div>
        </div>
        <label className="checkbox"><input type="checkbox" checked={form.isPublic} onChange={(e) => setForm((f) => ({ ...f, isPublic: e.target.checked }))} /> Keep this event published</label>
      </form>
    </Modal>
  );
}

function NoteModal({ shipmentId, onClose, onSaved }: { shipmentId: number; onClose: () => void; onSaved: () => void }) {
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { await api.shipments.addNote(shipmentId, note); onSaved(); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return (
    <Modal open title="Add internal note" onClose={onClose} footer={<><button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" form="note-form" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save note'}</button></>}>
      {error && <ErrorBanner message={error} />}
      <form id="note-form" onSubmit={submit}><Field label="Note" htmlFor="note" required><textarea id="note" className="textarea" value={note} onChange={(e) => setNote(e.target.value)} required autoFocus /></Field></form>
    </Modal>
  );
}

function EmailModal({ shipment, onClose, onSent }: { shipment: Shipment; onClose: () => void; onSent: () => void }) {
  const [to, setTo] = useState(shipment.recipient.email || '');
  const [subject, setSubject] = useState(`Shipment update for ${shipment.trackingReference}`);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { await api.emails.notifyShipment(shipment.id, { to: to || undefined, subject: subject || undefined, message: message || undefined }); onSent(); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return (
    <Modal open title="Email shipment update" onClose={onClose} footer={<><button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" form="email-form" className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send email'}</button></>}>
      {error && <ErrorBanner message={error} />}
      <form id="email-form" onSubmit={submit}>
        <Field label="To" htmlFor="m-to" hint="Defaults to the recipient email on file."><input id="m-to" className="input" type="email" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Field label="Subject" htmlFor="m-subject"><input id="m-subject" className="input" value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>
        <Field label="Message" htmlFor="m-message" hint="Optional note included above the tracking summary."><textarea id="m-message" className="textarea" value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
      </form>
    </Modal>
  );
}

function CancelModal({ shipment, onClose, onCancelled }: { shipment: Shipment; onClose: () => void; onCancelled: () => void }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { await api.shipments.cancel(shipment.id, reason); onCancelled(); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return (
    <Modal open title="Cancel shipment" onClose={onClose} footer={<><button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Keep shipment</button><button type="submit" form="cancel-form" className="btn btn-danger" disabled={busy}>{busy ? 'Cancelling…' : 'Cancel shipment'}</button></>}>
      <div className="notice mb-3"><span>⚠</span><span>Cancelling a shipment is recorded in the audit log. Invoices can no longer be created for it.</span></div>
      {error && <ErrorBanner message={error} />}
      <form id="cancel-form" onSubmit={submit}><Field label="Cancellation reason" htmlFor="cancel-reason" required><input id="cancel-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} required autoFocus /></Field></form>
    </Modal>
  );
}
