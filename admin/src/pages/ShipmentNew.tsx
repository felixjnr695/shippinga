import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { SHIPMENT_STATUSES, statusLabel, errorMessage } from '../lib/format';
import { PageHeader, Card, Field, ErrorBanner } from '../components/ui';
import { useToast } from '../components/Toast';

const initial = {
  customerId: '', senderName: '', senderCompany: '', senderEmail: '', senderPhone: '', senderAddress: '',
  senderCity: '', senderRegion: '', senderPostalCode: '', senderCountry: '',
  recipientName: '', recipientCompany: '', recipientEmail: '', recipientPhone: '', recipientAddress: '',
  recipientCity: '', recipientRegion: '', recipientPostalCode: '', recipientCountry: '',
  origin: '', destination: '', estimatedDeliveryDate: '', parcelDescription: '', parcelType: '', quantity: '', weightKg: '',
  packageLengthCm: '', packageWidthCm: '', packageHeightCm: '', specialHandling: '', customsInfo: '',
  declaredValue: '', declaredValueCurrency: '', showDeclaredValue: false,
  serviceType: '', status: 'created',
};
type FormState = typeof initial;

export function ShipmentNewPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState<FormState>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const customers = useAsync(() => api.customers.list({ pageSize: 100 }), []);

  const set = (key: keyof FormState) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setErrors({});
    setBusy(true);
    try {
      const payload: Record<string, unknown> = { ...form };
      payload.customerId = form.customerId ? Number(form.customerId) : null;
      payload.quantity = form.quantity === '' ? null : form.quantity;
      payload.weightKg = form.weightKg === '' ? null : form.weightKg;
      const res = await api.shipments.create(payload);
      toast.success(`Shipment ${res.shipment.trackingReference} created.`);
      navigate(`/shipments/${res.shipment.id}`);
    } catch (err) {
      if (err instanceof ApiError && err.details) setErrors(err.details);
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader title="Create shipment" subtitle="Book a consignment and generate its tracking reference." />
      {error && <ErrorBanner message={error} />}
      <form onSubmit={submit}>
        <Card title="Sender" subtitle="Who is dispatching the goods">
          <div className="form-grid">
            <Field label="Contact name" htmlFor="senderName" error={errors.senderName} required>
              <input id="senderName" className="input" value={form.senderName} onChange={set('senderName')} required />
            </Field>
            <Field label="Company" htmlFor="senderCompany" error={errors.senderCompany}>
              <input id="senderCompany" className="input" value={form.senderCompany} onChange={set('senderCompany')} />
            </Field>
            <Field label="Email" htmlFor="senderEmail" error={errors.senderEmail}>
              <input id="senderEmail" className="input" type="email" value={form.senderEmail} onChange={set('senderEmail')} />
            </Field>
            <Field label="Phone" htmlFor="senderPhone" error={errors.senderPhone}>
              <input id="senderPhone" className="input" value={form.senderPhone} onChange={set('senderPhone')} />
            </Field>
            <div className="span-2">
              <Field label="Address" htmlFor="senderAddress" error={errors.senderAddress}>
                <input id="senderAddress" className="input" value={form.senderAddress} onChange={set('senderAddress')} />
              </Field>
            </div>
            <Field label="City" htmlFor="senderCity" error={errors.senderCity}>
              <input id="senderCity" className="input" value={form.senderCity} onChange={set('senderCity')} />
            </Field>
            <Field label="State / region" htmlFor="senderRegion" error={errors.senderRegion}>
              <input id="senderRegion" className="input" value={form.senderRegion} onChange={set('senderRegion')} />
            </Field>
            <Field label="Postal code" htmlFor="senderPostalCode" error={errors.senderPostalCode}>
              <input id="senderPostalCode" className="input" value={form.senderPostalCode} onChange={set('senderPostalCode')} />
            </Field>
            <Field label="Country" htmlFor="senderCountry" error={errors.senderCountry}>
              <input id="senderCountry" className="input" value={form.senderCountry} onChange={set('senderCountry')} />
            </Field>
          </div>
        </Card>

        <Card title="Recipient" subtitle="Where the goods are going">
          <div className="form-grid">
            <Field label="Contact name" htmlFor="recipientName" error={errors.recipientName} required>
              <input id="recipientName" className="input" value={form.recipientName} onChange={set('recipientName')} required />
            </Field>
            <Field label="Company" htmlFor="recipientCompany" error={errors.recipientCompany}>
              <input id="recipientCompany" className="input" value={form.recipientCompany} onChange={set('recipientCompany')} />
            </Field>
            <Field label="Email" htmlFor="recipientEmail" error={errors.recipientEmail}>
              <input id="recipientEmail" className="input" type="email" value={form.recipientEmail} onChange={set('recipientEmail')} />
            </Field>
            <Field label="Phone" htmlFor="recipientPhone" error={errors.recipientPhone}>
              <input id="recipientPhone" className="input" value={form.recipientPhone} onChange={set('recipientPhone')} />
            </Field>
            <div className="span-2">
              <Field label="Address" htmlFor="recipientAddress" error={errors.recipientAddress}>
                <input id="recipientAddress" className="input" value={form.recipientAddress} onChange={set('recipientAddress')} />
              </Field>
            </div>
            <Field label="City" htmlFor="recipientCity" error={errors.recipientCity}>
              <input id="recipientCity" className="input" value={form.recipientCity} onChange={set('recipientCity')} />
            </Field>
            <Field label="State / region" htmlFor="recipientRegion" error={errors.recipientRegion}>
              <input id="recipientRegion" className="input" value={form.recipientRegion} onChange={set('recipientRegion')} />
            </Field>
            <Field label="Postal code" htmlFor="recipientPostalCode" error={errors.recipientPostalCode}>
              <input id="recipientPostalCode" className="input" value={form.recipientPostalCode} onChange={set('recipientPostalCode')} />
            </Field>
            <Field label="Country" htmlFor="recipientCountry" error={errors.recipientCountry}>
              <input id="recipientCountry" className="input" value={form.recipientCountry} onChange={set('recipientCountry')} />
            </Field>
          </div>
        </Card>

        <Card title="Route and parcel" subtitle="Origin, destination and cargo details">
          <div className="form-grid">
            <Field label="Origin" htmlFor="origin" error={errors.origin} required>
              <input id="origin" className="input" placeholder="City, Country" value={form.origin} onChange={set('origin')} required />
            </Field>
            <Field label="Destination" htmlFor="destination" error={errors.destination} required>
              <input id="destination" className="input" placeholder="City, Country" value={form.destination} onChange={set('destination')} required />
            </Field>
            <Field label="Estimated delivery date" htmlFor="estimatedDeliveryDate" error={errors.estimatedDeliveryDate} hint="Optional — shown publicly when recorded.">
              <input id="estimatedDeliveryDate" className="input" type="date" value={form.estimatedDeliveryDate} onChange={set('estimatedDeliveryDate')} />
            </Field>
            <Field label="Link to customer" htmlFor="customerId" hint="Optional — used for billing and history.">
              <select id="customerId" className="select" value={form.customerId} onChange={set('customerId')}>
                <option value="">No customer linked</option>
                {(customers.data?.items ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}{c.company ? ` — ${c.company}` : ''}</option>)}
              </select>
            </Field>
            <Field label="Service type" htmlFor="serviceType" error={errors.serviceType}>
              <input id="serviceType" className="input" placeholder="Air freight, Sea freight…" value={form.serviceType} onChange={set('serviceType')} />
            </Field>
            <Field label="Parcel type" htmlFor="parcelType" error={errors.parcelType}>
              <input id="parcelType" className="input" placeholder="pallet, box, container…" value={form.parcelType} onChange={set('parcelType')} />
            </Field>
            <Field label="Quantity" htmlFor="quantity" error={errors.quantity}>
              <input id="quantity" className="input" inputMode="numeric" value={form.quantity} onChange={set('quantity')} />
            </Field>
            <Field label="Weight (kg)" htmlFor="weightKg" error={errors.weightKg}>
              <input id="weightKg" className="input" inputMode="decimal" value={form.weightKg} onChange={set('weightKg')} />
            </Field>
            <Field label="Length (cm)" htmlFor="packageLengthCm" error={errors.packageLengthCm}>
              <input id="packageLengthCm" className="input" inputMode="decimal" value={form.packageLengthCm} onChange={set('packageLengthCm')} />
            </Field>
            <Field label="Width (cm)" htmlFor="packageWidthCm" error={errors.packageWidthCm}>
              <input id="packageWidthCm" className="input" inputMode="decimal" value={form.packageWidthCm} onChange={set('packageWidthCm')} />
            </Field>
            <Field label="Height (cm)" htmlFor="packageHeightCm" error={errors.packageHeightCm}>
              <input id="packageHeightCm" className="input" inputMode="decimal" value={form.packageHeightCm} onChange={set('packageHeightCm')} />
            </Field>
            <Field label="Initial status" htmlFor="status" error={errors.status}>
              <select id="status" className="select" value={form.status} onChange={set('status')}>
                {SHIPMENT_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
              </select>
            </Field>
            <div className="span-2">
              <Field label="Parcel description" htmlFor="parcelDescription" error={errors.parcelDescription}>
                <textarea id="parcelDescription" className="textarea" value={form.parcelDescription} onChange={set('parcelDescription')} placeholder="Describe the contents of the shipment" />
              </Field>
            </div>
            <div className="span-2">
              <Field label="Special handling requirements" htmlFor="specialHandling" error={errors.specialHandling}>
                <textarea id="specialHandling" className="textarea" value={form.specialHandling} onChange={set('specialHandling')} placeholder="Fragile, keep upright, temperature controlled…" />
              </Field>
            </div>
            <div className="span-2">
              <Field label="Customs information" htmlFor="customsInfo" error={errors.customsInfo} hint="Only shown publicly when declared-value disclosure is enabled below.">
                <textarea id="customsInfo" className="textarea" value={form.customsInfo} onChange={set('customsInfo')} placeholder="Customs declarations or commodity details" />
              </Field>
            </div>
            <Field label="Declared value" htmlFor="declaredValue" error={errors.declaredValue}>
              <input id="declaredValue" className="input" inputMode="decimal" value={form.declaredValue} onChange={set('declaredValue')} />
            </Field>
            <Field label="Currency" htmlFor="declaredValueCurrency" error={errors.declaredValueCurrency} hint="3-letter code, e.g. USD.">
              <input id="declaredValueCurrency" className="input" maxLength={3} value={form.declaredValueCurrency} onChange={set('declaredValueCurrency')} />
            </Field>
            <div className="span-2">
              <label className="checkbox">
                <input type="checkbox" checked={form.showDeclaredValue} onChange={(e) => setForm((f) => ({ ...f, showDeclaredValue: e.target.checked }))} />
                Approve customs and declared-value information for public tracking
              </label>
            </div>
          </div>
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Creating…' : 'Create shipment'}</button>
            <button type="button" className="btn btn-secondary" onClick={() => navigate('/shipments')} disabled={busy}>Cancel</button>
          </div>
        </Card>
      </form>
    </div>
  );
}
