import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { useDebounced } from '../lib/useDebounce';
import { errorMessage, formatDateTime, formatRelative, SHIPMENT_STATUSES, statusLabel, nowLocalInput } from '../lib/format';
import type { TrackingEvent } from '../lib/types';
import { PageHeader, Card, Badge, Spinner, EmptyState, ErrorBanner, Pagination, Modal, Field } from '../components/ui';
import { SearchBox, StatusFilter } from '../components/ListControls';
import { useToast } from '../components/Toast';
import { LocationMap } from '../components/LocationMap';

const options = SHIPMENT_STATUSES.map((s) => ({ value: s, label: statusLabel(s) }));

export function TrackingHistoryPage() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [correcting, setCorrecting] = useState<TrackingEvent | null>(null);
  const debouncedQ = useDebounced(q);
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(
    () => api.tracking.list({ q: debouncedQ || undefined, status: status || undefined, page, pageSize }),
    [debouncedQ, status, page, pageSize],
  );

  const togglePublish = async (evt: TrackingEvent) => {
    try {
      await api.tracking.publish(evt.id, !evt.isPublic);
      toast.success(evt.isPublic ? 'Event hidden from public tracking.' : 'Event published.');
      reload();
    } catch (err) { toast.error(errorMessage(err)); }
  };

  return (
    <div>
      <PageHeader title="Tracking history" subtitle="All shipment events, including internal updates and auditable corrections." />
      <Card padded={false}>
        <div style={{ padding: '16px 16px 0' }}>
          <div className="toolbar">
            <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search reference, title or location" />
            <StatusFilter value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={options} />
          </div>
        </div>
        {error && <div style={{ padding: '0 16px' }}><ErrorBanner message={error} /></div>}
        {loading && !data ? <Spinner /> : !data || data.items.length === 0 ? (
          <EmptyState title="No tracking events" message="Tracking updates added to shipments will appear here." />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Event time</th><th>Shipment</th><th>Update</th><th>Status</th><th>Location</th><th>Visibility</th><th /></tr></thead>
                <tbody>
                  {data.items.map((evt) => (
                    <tr key={evt.id} style={evt.isActive ? undefined : { opacity: 0.6 }}>
                      <td className="nowrap small" title={formatDateTime(evt.eventAt)}>{formatDateTime(evt.eventAt)}</td>
                      <td>{evt.shipmentId ? <Link className="mono small" to={`/shipments/${evt.shipmentId}`}>{evt.trackingReference || `#${evt.shipmentId}`}</Link> : '—'}</td>
                      <td>
                        <div>{evt.title}</div>
                        {!evt.isActive && <span className="tag">Superseded</span>}
                      </td>
                      <td><Badge value={evt.status} label={statusLabel(evt.status)} /></td>
                      <td className="small muted">{evt.locationName || '—'}</td>
                      <td>{evt.isActive ? (evt.isPublic ? <span className="badge" data-tone="info">Public</span> : <span className="tag">Internal</span>) : <span className="tag">History</span>}</td>
                      <td className="table-actions">
                        {evt.isActive && <button type="button" className="btn btn-ghost btn-sm" onClick={() => togglePublish(evt)}>{evt.isPublic ? 'Unpublish' : 'Publish'}</button>}
                        {evt.isActive && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCorrecting(evt)}>Correct</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} />
          </>
        )}
      </Card>
      {correcting && (
        <CorrectModal
          event={correcting}
          onClose={() => setCorrecting(null)}
          onSaved={() => { setCorrecting(null); reload(); toast.success('Correction saved with audit trail.'); }}
        />
      )}
    </div>
  );
}

function CorrectModal({ event, onClose, onSaved }: { event: TrackingEvent; onClose: () => void; onSaved: () => void }) {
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
    <Modal open title="Correct tracking event" onClose={onClose} size="lg" footer={<><button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" form="correct-event-global" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save correction'}</button></>}>
      <div className="notice mb-3"><span>⚠</span><span>{event.trackingReference ? `${event.trackingReference}: ` : ''}the original event is retained and marked superseded.</span></div>
      {error && <ErrorBanner message={error} />}
      <form id="correct-event-global" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Status" htmlFor="cg-status" required><select id="cg-status" className="select" value={form.status} onChange={set('status')}>{SHIPMENT_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}</select></Field>
          <Field label="Event date and time" htmlFor="cg-at" required><input id="cg-at" className="input" type="datetime-local" value={form.eventAt} onChange={set('eventAt')} required /></Field>
          <div className="span-2"><Field label="Title" htmlFor="cg-title" required><input id="cg-title" className="input" value={form.title} onChange={set('title')} required /></Field></div>
          <div className="span-2"><Field label="Description" htmlFor="cg-desc"><textarea id="cg-desc" className="textarea" value={form.description} onChange={set('description')} /></Field></div>
          <Field label="Location name" htmlFor="cg-loc"><input id="cg-loc" className="input" value={form.locationName} onChange={set('locationName')} /></Field>
          <Field label="Location address" htmlFor="cg-addr"><input id="cg-addr" className="input" value={form.locationAddress} onChange={set('locationAddress')} /></Field>
          <Field label="Latitude" htmlFor="cg-lat"><input id="cg-lat" className="input" value={form.latitude} onChange={set('latitude')} /></Field>
          <Field label="Longitude" htmlFor="cg-lng"><input id="cg-lng" className="input" value={form.longitude} onChange={set('longitude')} /></Field>
          <div className="span-2"><LocationMap latitude={form.latitude} longitude={form.longitude} onChange={(lat, lng) => setForm((f) => ({ ...f, latitude: lat, longitude: lng }))} height={220} /></div>
          <div className="span-2"><Field label="Correction reason" htmlFor="cg-reason" required><input id="cg-reason" className="input" value={form.reason} onChange={set('reason')} required /></Field></div>
          <div className="span-2"><Field label="Internal note" htmlFor="cg-note"><textarea id="cg-note" className="textarea" value={form.internalNote} onChange={set('internalNote')} /></Field></div>
        </div>
        <label className="checkbox"><input type="checkbox" checked={form.isPublic} onChange={(e) => setForm((f) => ({ ...f, isPublic: e.target.checked }))} /> Keep this event published</label>
      </form>
    </Modal>
  );
}
