import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { errorMessage } from '../lib/format';
import { PageHeader, Card, Spinner, ErrorBanner, Field } from '../components/ui';
import { useToast } from '../components/Toast';
import { LocationMap } from '../components/LocationMap';

const LABELS: Record<string, { label: string; hint?: string }> = {
  company_name: { label: 'Company name' },
  company_legal_name: { label: 'Legal name' },
  company_address: { label: 'Address' },
  company_email: { label: 'Email' },
  company_phone: { label: 'Phone' },
  company_website: { label: 'Website' },
  company_tax_id: { label: 'Tax / VAT ID' },
  default_currency: { label: 'Default currency', hint: '3-letter ISO code, e.g. USD.' },
  default_tax_rate: { label: 'Default tax rate (%)' },
  invoice_terms: { label: 'Invoice terms' },
  map_tile_url: { label: 'Map tile URL', hint: 'Leaflet tile template, e.g. https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png' },
  map_tile_attribution: { label: 'Map attribution' },
  map_default_lat: { label: 'Default latitude' },
  map_default_lng: { label: 'Default longitude' },
  map_default_zoom: { label: 'Default zoom' },
};

const COMPANY_KEYS = ['company_name', 'company_legal_name', 'company_address', 'company_email', 'company_phone', 'company_website', 'company_tax_id'];
const BILLING_KEYS = ['default_currency', 'default_tax_rate', 'invoice_terms'];
const MAP_KEYS = ['map_tile_url', 'map_tile_attribution', 'map_default_lat', 'map_default_lng', 'map_default_zoom'];

export function SettingsPage() {
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => api.settings.get(), []);
  const [values, setValues] = useState<Record<string, string>>({});
  const [initialized, setInitialized] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    if (initialized || !data) return;
    setValues({ ...data.settings });
    setInitialized(true);
  }, [data, initialized]);

  if (loading && !data) return <Spinner label="Loading settings…" />;
  if (error && !data) return <ErrorBanner message={error} />;
  if (!data) return null;

  const set = (key: string) => (e: { target: { value: string } }) => setValues((v) => ({ ...v, [key]: e.target.value }));

  const renderField = (key: string) => {
    const meta = LABELS[key] || { label: key };
    if (key === 'invoice_terms') {
      return <div key={key} className="span-2"><Field label={meta.label} htmlFor={`s-${key}`} hint={meta.hint}><textarea id={`s-${key}`} className="textarea" value={values[key] ?? ''} onChange={set(key)} /></Field></div>;
    }
    return (
      <div key={key}>
        <Field label={meta.label} htmlFor={`s-${key}`} hint={meta.hint}>
          <input id={`s-${key}`} className="input" value={values[key] ?? ''} onChange={set(key)} />
        </Field>
      </div>
    );
  };

  const changed = Object.keys(values).filter((k) => values[k] !== (data.settings[k] ?? ''));
  const dirty = changed.length > 0;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!dirty) return;
    setSaving(true); setSaveError('');
    try {
      const payload: Record<string, string> = {};
      for (const key of changed) payload[key] = values[key];
      await api.settings.update(payload);
      toast.success(`Saved ${changed.length} setting${changed.length === 1 ? '' : 's'}.`);
      reload();
    } catch (err) { setSaveError(errorMessage(err)); } finally { setSaving(false); }
  };

  const mapLat = values.map_default_lat ?? '';
  const mapLng = values.map_default_lng ?? '';

  return (
    <div>
      <PageHeader title="Settings" subtitle="Company details, billing defaults and tracking map configuration. Super Admin access only." />
      {saveError && <ErrorBanner message={saveError} />}
      <form onSubmit={save}>
        <Card title="Company profile" subtitle="Used on invoices, receipts, emails and public pages">
          <div className="form-grid">{COMPANY_KEYS.map(renderField)}</div>
        </Card>
        <Card title="Billing defaults">
          <div className="form-grid">{BILLING_KEYS.map(renderField)}</div>
        </Card>
        <Card title="Tracking map" subtitle="Tile provider and default map position used on the public tracking page.">
          <div className="form-grid">
            {MAP_KEYS.filter((k) => k !== 'map_default_lat' && k !== 'map_default_lng' && k !== 'map_default_zoom').map(renderField)}
            {renderField('map_default_zoom')}
          </div>
          <div className="divider" />
          <div className="form-grid">
            {renderField('map_default_lat')}
            {renderField('map_default_lng')}
          </div>
          <div style={{ marginTop: 8 }}>
            <LocationMap latitude={mapLat} longitude={mapLng} height={260} onChange={(lat, lng) => setValues((v) => ({ ...v, map_default_lat: lat, map_default_lng: lng }))} />
          </div>
        </Card>
        <Card>
          <div className="inline-actions" style={{ justifyContent: 'space-between' }}>
            <span className="muted small">{dirty ? `${changed.length} unsaved change(s)` : 'All changes saved.'}</span>
            <div className="inline-actions">
              <button type="button" className="btn btn-secondary" disabled={!dirty || saving} onClick={() => { setValues({ ...data.settings }); setSaveError(''); }}>Discard</button>
              <button type="submit" className="btn btn-primary" disabled={!dirty || saving}>{saving ? 'Saving…' : 'Save settings'}</button>
            </div>
          </div>
          {data.protectedKeys.length > 0 && <p className="small muted mt-3">Informational: {data.protectedKeys.length} setting(s) are flagged as protected in the database, but all listed keys are editable here.</p>}
        </Card>
      </form>
    </div>
  );
}
