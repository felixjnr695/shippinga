import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { ENQUIRY_STATUSES, ENQUIRY_STATUS_LABELS, errorMessage, formatDateTime, humanize, statusLabel } from '../lib/format';
import { PageHeader, Card, Badge, Spinner, ErrorBanner, DefinitionList, Field } from '../components/ui';
import { useToast } from '../components/Toast';
import { Icon } from '../components/Icon';

export function EnquiryDetailPage() {
  const { id } = useParams();
  const enquiryId = Number(id);
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => api.enquiries.get(enquiryId), [enquiryId]);
  const [status, setStatus] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [note, setNote] = useState('');
  const [activityType, setActivityType] = useState('note');
  const [busy, setBusy] = useState(false);

  if (loading && !data) return <Spinner label="Loading enquiry…" />;
  if (error && !data) return <div><ErrorBanner message={error} /><Link to="/enquiries" className="btn btn-secondary">Back to enquiries</Link></div>;
  if (!data) return null;
  const { enquiry, followUps } = data;
  const currentStatus = status || enquiry.status;

  const saveStatus = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true);
    try { await api.enquiries.update(enquiry.id, { status: currentStatus, note: statusNote || undefined }); toast.success('Enquiry status updated.'); setStatusNote(''); reload(); }
    catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };

  const addFollowUp = async (e: FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    setBusy(true);
    try { await api.enquiries.followUp(enquiry.id, { activityType, note }); toast.success('Follow-up recorded.'); setNote(''); reload(); }
    catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader
        title={enquiry.reference}
        subtitle={`${enquiry.name} · ${enquiry.email}`}
        actions={<><Badge value={enquiry.status} label={statusLabel(enquiry.status)} /><a className="btn btn-secondary" href={`mailto:${enquiry.email}`}><Icon name="email" size={16} /> Reply by email</a></>}
      />
      <div className="grid cols-3" style={{ alignItems: 'start' }}>
        <div style={{ gridColumn: 'span 2' }}>
          <Card title={enquiry.topic || 'Message'}>
            <div style={{ whiteSpace: 'pre-wrap', fontSize: 14 }}>{enquiry.message}</div>
            <div className="divider" />
            <DefinitionList items={[
              { label: 'Contact', value: enquiry.name },
              { label: 'Company', value: enquiry.company || '—' },
              { label: 'Email', value: enquiry.email },
              { label: 'Source', value: humanize(enquiry.source) },
              { label: 'Received', value: formatDateTime(enquiry.createdAt) },
              { label: 'Updated', value: formatDateTime(enquiry.updatedAt) },
            ]} />
          </Card>
          <Card title="Follow-ups" subtitle="Keep a record of how this enquiry was handled">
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
              <Field label="Status" htmlFor="en-status"><select id="en-status" className="select" value={currentStatus} onChange={(e) => setStatus(e.target.value)}>{ENQUIRY_STATUSES.map((s) => <option key={s} value={s}>{ENQUIRY_STATUS_LABELS[s]}</option>)}</select></Field>
              <Field label="Note" htmlFor="en-note" hint="Optional — recorded as a follow-up."><textarea id="en-note" className="textarea" value={statusNote} onChange={(e) => setStatusNote(e.target.value)} /></Field>
              <button type="submit" className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Saving…' : 'Update status'}</button>
            </form>
          </Card>
          <Card title="Actions">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <a className="btn btn-secondary" href={`mailto:${enquiry.email}?subject=Re: ${encodeURIComponent(enquiry.reference)}`}><Icon name="email" size={16} /> Reply by email</a>
              <Link to="/enquiries" className="btn btn-ghost"><Icon name="back" size={16} /> All enquiries</Link>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
