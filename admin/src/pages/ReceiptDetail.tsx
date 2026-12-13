import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, apiUrl } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { errorMessage, formatDate, formatDateTime, money } from '../lib/format';
import { PageHeader, Card, Spinner, ErrorBanner, DefinitionList, Badge, Modal, Field } from '../components/ui';
import { useToast } from '../components/Toast';
import { Icon } from '../components/Icon';

export function ReceiptDetailPage() {
  const { id } = useParams();
  const receiptId = Number(id);
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => api.receipts.get(receiptId), [receiptId]);
  const [emailOpen, setEmailOpen] = useState(false);

  if (loading && !data) return <Spinner label="Loading receipt…" />;
  if (error && !data) return <div><ErrorBanner message={error} /><Link to="/receipts" className="btn btn-secondary">Back to receipts</Link></div>;
  if (!data) return null;
  const { receipt, payment } = data;

  return (
    <div>
      <PageHeader
        title={receipt.receiptNumber}
        subtitle={`Receipt for invoice ${receipt.invoiceNumber}`}
        actions={<>
          <a className="btn btn-secondary" href={apiUrl(`/api/receipts/${receipt.id}/pdf`)} target="_blank" rel="noreferrer"><Icon name="download" size={16} /> PDF</a>
          <button type="button" className="btn btn-primary" onClick={() => setEmailOpen(true)}><Icon name="email" size={16} /> Email receipt</button>
        </>}
      />
      <div className="grid cols-2" style={{ alignItems: 'start' }}>
        <Card title="Receipt">
          <DefinitionList
            items={[
              { label: 'Receipt number', value: <span className="mono">{receipt.receiptNumber}</span> },
              { label: 'Amount', value: money(receipt.amount, receipt.currency) },
              { label: 'Payment date', value: formatDate(receipt.paymentDate) },
              { label: 'Issued at', value: formatDateTime(receipt.issuedAt) },
              { label: 'Verification reference', value: <span className="mono">{receipt.verificationRef}</span> },
              { label: 'Payment status', value: <Badge value={receipt.paymentStatus} label={receipt.paymentStatus} /> },
            ]}
          />
          <div className="divider" />
          <DefinitionList
            items={[
              { label: 'Invoice total', value: money(receipt.invoiceTotal, receipt.currency) },
              { label: 'Total paid after', value: money(receipt.totalPaidAfter, receipt.currency) },
              { label: 'Remaining after', value: money(receipt.remainingAfter, receipt.currency) },
            ]}
          />
        </Card>
        <Card title="Customer and references">
          <DefinitionList
            items={[
              { label: 'Customer', value: receipt.customerName || '—' },
              { label: 'Company', value: receipt.customerCompany || '—' },
              { label: 'Email', value: receipt.customerEmail || '—' },
              { label: 'Invoice', value: <Link className="mono" to={`/invoices/${receipt.invoiceId}`}>{receipt.invoiceNumber}</Link> },
              { label: 'Shipment', value: <Link className="mono" to={`/shipments/${receipt.shipmentId}`}>{receipt.trackingReference}</Link> },
              { label: 'Payment reference', value: <span className="mono">{receipt.paymentReference || payment.paymentReference || '—'}</span> },
              { label: 'Transaction reference', value: payment.referenceNumber || '—' },
              { label: 'Payer', value: payment.payerName || '—' },
              { label: 'Payment note', value: payment.note || '—' },
            ]}
          />
        </Card>
      </div>
      {emailOpen && (
        <EmailModal receiptId={receipt.id} defaultTo={receipt.customerEmail || ''} onClose={() => setEmailOpen(false)} onSent={() => { setEmailOpen(false); reload(); toast.success('Receipt emailed.'); }} />
      )}
    </div>
  );
}

function EmailModal({ receiptId, defaultTo, onClose, onSent }: { receiptId: number; defaultTo: string; onClose: () => void; onSent: () => void }) {
  const [to, setTo] = useState(defaultTo);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await api.receipts.email(receiptId, { to: to || undefined }); onSent(); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return (
    <Modal open title="Email receipt" onClose={onClose} footer={<><button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" form="email-receipt-detail" className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send receipt'}</button></>}>
      {error && <ErrorBanner message={error} />}
      <form id="email-receipt-detail" onSubmit={submit}><Field label="To" htmlFor="erd-to"><input id="erd-to" className="input" type="email" value={to} onChange={(e) => setTo(e.target.value)} /></Field></form>
    </Modal>
  );
}
