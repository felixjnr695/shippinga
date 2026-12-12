import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Search, MapPin, Package, ArrowRight, CheckCircle2, AlertTriangle } from 'lucide-react';
import { SEO } from '../components/common/SEO';
import { publicApi, PublicApiError, type MapConfig, type TrackingEvent, type TrackingShipment } from '../lib/api';

const STATUS_LABELS: Record<string, string> = {
  created: 'Created',
  ready_for_dispatch: 'Ready for dispatch',
  picked_up: 'Picked up',
  in_transit: 'In transit',
  at_facility: 'At facility',
  customs_processing: 'Customs processing',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  exception: 'Exception',
  on_hold: 'On hold',
  cancelled: 'Cancelled',
};

function statusLabel(status: string): string {
  return STATUS_LABELS[status] || status.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());
}

function parseDate(value?: string | null): Date | null {
  if (!value) return null;
  const normalized = value.includes('T') ? value : value.replace(' ', 'T');
  const hasZone = /[zZ]|[+-]\d\d:?\d\d$/.test(normalized);
  const date = new Date(hasZone ? normalized : `${normalized}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(value?: string | null): string {
  const date = parseDate(value);
  return date ? date.toLocaleString('en-CA', { dateStyle: 'medium', timeStyle: 'short' }) : 'Not recorded';
}

function formatDateOnly(value?: string | null): string {
  if (!value) return '';
  const date = parseDate(`${String(value).slice(0, 10)}T00:00:00Z`);
  return date ? date.toLocaleDateString('en-CA', { dateStyle: 'medium', timeZone: 'UTC' }) : '';
}

function PartyDetails({ party }: { party: TrackingShipment['sender'] }) {
  const rows: Array<[string, string | null]> = [
    ['Name', party.name],
    ['Company', party.company],
    ['Address', party.address],
    ['City', party.city],
    ['Region', party.region],
    ['Postal code', party.postalCode],
    ['Country', party.country],
    ['Email', party.emailMasked],
    ['Phone', party.phoneMasked],
  ];
  return <dl className="tracking-details">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || 'Not provided'}</dd></div>)}</dl>;
}

function TrackingMap({ shipment }: { shipment: TrackingShipment }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [config, setConfig] = useState<MapConfig | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    publicApi.mapConfig().then(c => { if (!cancelled) setConfig(c); }).catch(() => { if (!cancelled) setConfig({ tileUrl: '', attribution: '', defaultLat: null, defaultLng: null, defaultZoom: 2 }); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !config || !shipment.hasMapData) return;
    const points: L.LatLngTuple[] = [];
    let map: L.Map;
    try {
      map = L.map(container, { scrollWheelZoom: false, keyboard: true });
    } catch {
      setFailed(true);
      return;
    }
    if (config.tileUrl) {
      L.tileLayer(config.tileUrl, { attribution: config.attribution || undefined, maxZoom: 19 }).addTo(map);
    }
    for (const event of shipment.mapEvents) {
      if (event.latitude === null || event.longitude === null) continue;
      const point: L.LatLngTuple = [event.latitude, event.longitude];
      points.push(point);
      L.circleMarker(point, { radius: 7, color: '#0B1B2B', weight: 2, fillColor: '#2E7C8C', fillOpacity: 1 })
        .addTo(map)
        .bindPopup(`<strong>${event.title || statusLabel(event.status)}</strong>${event.locationName ? `<br>${event.locationName}` : ''}${event.eventAt ? `<br>${formatDate(event.eventAt)}` : ''}`);
    }
    if (points.length > 1) {
      L.polyline(points, { color: '#2E7C8C', weight: 3, opacity: 0.75, dashArray: '6 8' }).addTo(map);
      map.fitBounds(points, { padding: [32, 32], maxZoom: 8 });
    } else if (points.length === 1) {
      map.setView(points[0], 7);
    } else if (config.defaultLat !== null && config.defaultLng !== null) {
      map.setView([config.defaultLat, config.defaultLng], config.defaultZoom || 2);
    } else {
      map.setView([20, 0], 2);
    }
    const resize = window.setTimeout(() => map.invalidateSize(), 150);
    return () => { window.clearTimeout(resize); map.remove(); };
  }, [config, shipment]);

  if (!shipment.hasMapData) return null;
  if (failed) return <p className="tracking-map-fallback">A map preview is unavailable in this browser. Recorded locations are listed above.</p>;
  return <div className="tracking-map"><div ref={containerRef} className="tracking-map-canvas" role="img" aria-label="Map of published shipment tracking locations" /></div>;
}

function Timeline({ events }: { events: TrackingEvent[] }) {
  if (!events.length) {
    return <p className="tracking-empty">No public updates have been shared yet. Please check back later or contact our team.</p>;
  }
  return <ol className="tracking-timeline">{events.map((event, index) => <li key={`${event.eventAt}-${event.status}-${index}`}>
    <span className="tracking-timeline-dot" aria-hidden="true" />
    <div>
      <p className="tracking-timeline-title">{event.title || statusLabel(event.status)}</p>
      <p className="tracking-timeline-meta">{[formatDate(event.eventAt), event.locationName].filter(Boolean).join(' · ')}</p>
      {event.description && <p>{event.description}</p>}
      {event.locationAddress && event.locationAddress !== event.locationName && <p className="tracking-timeline-address">{event.locationAddress}</p>}
    </div>
  </li>)}</ol>;
}

function ShipmentResult({ shipment }: { shipment: TrackingShipment }) {
  const dimensions = shipment.packageDimensions
    ? [
        shipment.packageDimensions.lengthCm !== null ? `${shipment.packageDimensions.lengthCm} cm L` : null,
        shipment.packageDimensions.widthCm !== null ? `${shipment.packageDimensions.widthCm} cm W` : null,
        shipment.packageDimensions.heightCm !== null ? `${shipment.packageDimensions.heightCm} cm H` : null,
      ].filter(Boolean).join(' × ')
    : null;
  const declared = shipment.declaredValue
    ? `${shipment.declaredValue.currency ? `${shipment.declaredValue.currency} ` : ''}${shipment.declaredValue.amount}`
    : null;
  const estimated = formatDateOnly(shipment.estimatedDeliveryDate);

  return <div className="tracking-result" id="tracking-result">
    <div className="tracking-summary">
      <div>
        <p className="eyebrow"><span className="eyebrow-dot" />TRACKING REFERENCE</p>
        <h2>{shipment.trackingReference}</h2>
        <p className="tracking-route">{[shipment.origin, shipment.destination].filter(Boolean).join(' → ') || 'Route details not shared'}</p>
      </div>
      <span className="tracking-status"><CheckCircle2 size={16} aria-hidden="true" />{statusLabel(shipment.currentStatus)}</span>
    </div>
    <div className="tracking-meta-grid">
      <div><span>Booking date</span><strong>{formatDate(shipment.bookingDate)}</strong></div>
      <div><span>Last tracking update</span><strong>{shipment.lastTrackingUpdate ? formatDate(shipment.lastTrackingUpdate) : 'No public updates yet'}</strong></div>
      {estimated && <div><span>Estimated delivery</span><strong>{estimated}</strong></div>}
    </div>

    <div className="tracking-columns">
      <section className="tracking-card"><p className="eyebrow">SENDER</p><h3>Sender information</h3><PartyDetails party={shipment.sender} /></section>
      <section className="tracking-card"><p className="eyebrow">RECEIVER</p><h3>Delivery information</h3><PartyDetails party={shipment.receiver} /></section>
    </div>

    <section className="tracking-card">
      <p className="eyebrow">CONTENTS</p>
      <h3>Shipment contents and package specifications</h3>
      <dl className="tracking-details">
        <div><dt>Description</dt><dd>{shipment.parcelDescription || 'Not provided'}</dd></div>
        <div><dt>Package type</dt><dd>{shipment.parcelType || 'Not provided'}</dd></div>
        <div><dt>Quantity</dt><dd>{shipment.quantity !== null ? shipment.quantity : 'Not provided'}</dd></div>
        <div><dt>Weight</dt><dd>{shipment.weightKg !== null ? `${shipment.weightKg} kg` : 'Not provided'}</dd></div>
        <div><dt>Dimensions</dt><dd>{dimensions || 'Not provided'}</dd></div>
        <div><dt>Special handling</dt><dd>{shipment.specialHandling || 'Not provided'}</dd></div>
        {declared && <div><dt>Declared value</dt><dd>{declared}</dd></div>}
        {shipment.customsInfo && <div><dt>Customs information</dt><dd>{shipment.customsInfo}</dd></div>}
      </dl>
    </section>

    <section className="tracking-card">
      <p className="eyebrow">JOURNEY</p>
      <h3>Origin to destination</h3>
      <div className="tracking-route-band">
        <div><span>Origin</span><strong>{shipment.origin || 'Not recorded'}</strong></div>
        <ArrowRight size={20} aria-hidden="true" />
        <div><span>Destination</span><strong>{shipment.destination || 'Not recorded'}</strong></div>
      </div>
      {shipment.transitLocations.length > 0 && <div className="tracking-transit"><h4>Recorded locations</h4><ul>{shipment.transitLocations.map(location => <li key={location.name}><MapPin size={14} aria-hidden="true" />{location.name}</li>)}</ul></div>}
      <TrackingMap shipment={shipment} />
      <h4 className="tracking-history-title">Tracking history</h4>
      <Timeline events={shipment.timeline} />
      <p className="tracking-caveat">Locations reflect tracking updates published by the GTN team; this is not live GPS tracking.</p>
    </section>
  </div>;
}

export function TrackingPage() {
  const [params, setParams] = useSearchParams();
  const initial = (params.get('tracking') || '').trim();
  const [reference, setReference] = useState(initial);
  const [shipment, setShipment] = useState<TrackingShipment | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);

  const run = async (value: string) => {
    const ref = value.trim();
    if (!ref) { setError('Enter a tracking reference to search.'); setShipment(null); setNotFound(false); return; }
    setLoading(true); setError(''); setNotFound(false);
    try {
      const body = await publicApi.tracking(ref);
      setShipment(body.shipment);
      window.setTimeout(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    } catch (err) {
      setShipment(null);
      if (err instanceof PublicApiError && err.status === 404) {
        setNotFound(true);
        setError(err.message);
      } else {
        setError(err instanceof PublicApiError ? err.message : 'Tracking is unavailable right now. Please try again shortly.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { if (initial) void run(initial); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const next = new URLSearchParams(params);
    if (reference.trim()) next.set('tracking', reference.trim()); else next.delete('tracking');
    setParams(next);
    void run(reference);
  };

  return <>
    <SEO title="Track a Shipment | Global Transport Network" description="Track a Global Transport Network shipment. Enter your GTN tracking reference to see shipment status, package details, journey and published tracking history." path="/track" />
    <section className="page-hero tracking-hero">
      <div className="container page-hero-inner">
        <div>
          <p className="eyebrow"><span className="eyebrow-dot" />SHIPMENT TRACKING</p>
          <h1>Track your shipment.</h1>
          <p>Enter the GTN tracking reference provided for your shipment to see its public status, package details and recorded journey.</p>
          <form className="tracking-form" onSubmit={onSubmit} noValidate>
            <label htmlFor="tracking-reference">Tracking reference</label>
            <div className="tracking-form-row">
              <input id="tracking-reference" value={reference} onChange={event => setReference(event.target.value)} placeholder="e.g. GTN-XXXXXXXX" autoComplete="off" aria-describedby="tracking-help" />
              <button className="button button--primary" type="submit" disabled={loading}>{loading ? 'Searching…' : <>Track <Search size={17} aria-hidden="true" /></>}</button>
            </div>
            <p id="tracking-help" className="tracking-help">Only shipment details and updates shared publicly by our team are shown. Need more detail? <Link to="/contact">Contact us</Link>.</p>
          </form>
        </div>
        <div className="page-hero-art page-hero-art--abstract tracking-hero-art" aria-hidden="true"><Package /><span /></div>
      </div>
    </section>
    <section className="section tracking-section">
      <div className="container">
        <div aria-live="polite">
          {loading && <div className="tracking-state"><span className="tracking-spinner" aria-hidden="true" /><p>Looking up your shipment…</p></div>}
          {!loading && error && <div className={`tracking-state ${notFound ? 'tracking-state--not-found' : 'tracking-state--error'}`}><AlertTriangle size={24} aria-hidden="true" /><h2>{notFound ? 'We couldn’t find that shipment' : 'Tracking is unavailable right now'}</h2><p>{error}</p><Link className="button button--outline" to="/contact">Contact GTN</Link></div>}
        </div>
        <div ref={resultRef}>{!loading && shipment && <ShipmentResult shipment={shipment} />}</div>
        {!loading && !error && !shipment && <div className="tracking-state"><Package size={28} aria-hidden="true" /><h2>Shipment visibility</h2><p>Enter your GTN tracking reference above to see the latest public status, shipment details, journey and locations.</p></div>}
      </div>
    </section>
  </>;
}
