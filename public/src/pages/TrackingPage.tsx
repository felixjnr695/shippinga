import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Search, MapPin, Package, ArrowRight, AlertTriangle, CheckCircle2, Clock3, Route, ShieldCheck, CircleDashed, Download, Printer, Copy } from 'lucide-react';
import { SEO } from '../components/common/SEO';
import { publicApi, PublicApiError, type MapConfig, type TrackingEvent, type TrackingShipment } from '../lib/api';

const STATUS_LABELS: Record<string, string> = {
  created: 'Shipment created',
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

const PROGRESS_STEPS = [
  { key: 'booked', label: 'Booked', match: ['created', 'ready_for_dispatch'] },
  { key: 'collected', label: 'Collected', match: ['picked_up'] },
  { key: 'in_transit', label: 'In transit', match: ['in_transit', 'at_facility', 'customs_processing'] },
  { key: 'out_for_delivery', label: 'Out for delivery', match: ['out_for_delivery'] },
  { key: 'delivered', label: 'Delivered', match: ['delivered'] },
] as const;

const TERMINAL = new Set(['exception', 'on_hold', 'cancelled']);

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

function maskOrValue(value: string | null | undefined): string {
  return value || 'Not provided';
}

function isTerminal(status: string): boolean {
  return TERMINAL.has(status);
}

function progressIndex(status: string): number {
  const idx = PROGRESS_STEPS.findIndex(step => (step.match as readonly string[]).includes(status));
  if (idx >= 0) return idx;
  if (status === 'exception' || status === 'on_hold' || status === 'cancelled') return 2;
  return 0;
}

function statusTone(status: string): 'good' | 'warn' | 'bad' | 'neutral' {
  if (status === 'delivered') return 'good';
  if (status === 'exception' || status === 'cancelled') return 'bad';
  if (status === 'on_hold') return 'warn';
  return 'neutral';
}

function PartyCard({ title, party }: { title: string; party: TrackingShipment['sender'] }) {
  const rows: Array<[string, string | null]> = ([
    ['Name', party.name],
    ['Company', party.company],
    ['Address', party.address],
    ['City', party.city],
    ['Region', party.region],
    ['Postal code', party.postalCode],
    ['Country', party.country],
    ['Email', party.emailMasked],
    ['Phone', party.phoneMasked],
  ] as Array<[string, string | null]>).filter(([, value]) => Boolean(value));
  return <section className="track-card">
    <p className="eyebrow"><span className="eyebrow-dot" />{title}</p>
    <dl className="track-details">
      {rows.length ? rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{maskOrValue(value)}</dd></div>) : <div><dt>Details</dt><dd>Not provided</dd></div>}
    </dl>
  </section>;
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
      L.circleMarker(point, { radius: 6, color: '#0B1B2B', weight: 2, fillColor: '#2E7C8C', fillOpacity: 1 })
        .addTo(map)
        .bindPopup(`<strong>${event.title || statusLabel(event.status)}</strong>${event.locationName ? `<br>${event.locationName}` : ''}${event.eventAt ? `<br>${formatDate(event.eventAt)}` : ''}`);
    }
    if (points.length > 1) {
      L.polyline(points, { color: '#2E7C8C', weight: 3, opacity: 0.75, dashArray: '6 8' }).addTo(map);
      map.fitBounds(points, { padding: [28, 28], maxZoom: 7 });
    } else if (points.length === 1) {
      map.setView(points[0], 7);
    } else if (config.defaultLat !== null && config.defaultLng !== null) {
      map.setView([config.defaultLat, config.defaultLng], config.defaultZoom || 2);
    } else {
      map.setView([20, 0], 2);
    }
    const resize = window.setTimeout(() => map.invalidateSize(), 120);
    return () => { window.clearTimeout(resize); map.remove(); };
  }, [config, shipment]);

  if (!shipment.hasMapData) return null;
  if (failed) return <p className="track-muted">A map preview is unavailable in this browser. Recorded locations are listed below.</p>;
  return <div className="track-map"><div ref={containerRef} className="track-map-canvas" role="img" aria-label="Map of published shipment locations" /></div>;
}

function Timeline({ events, currentStatus }: { events: TrackingEvent[]; currentStatus: string }) {
  if (!events.length) return <p className="track-muted">No public tracking updates have been published yet. Please check back later or contact our team.</p>;
  const ordered = [...events].reverse();
  return <ol className="track-timeline">{ordered.map((event, index) => {
    const current = index === 0 && event.status === currentStatus;
    return <li key={`${event.eventAt}-${event.status}-${index}`} className={current ? 'is-current' : ''}>
      <span className="track-timeline-dot" aria-hidden="true">{current ? <CheckCircle2 size={14}/> : <span className="track-timeline-dot-inner" />}</span>
      <div className="track-timeline-body">
        <div className="track-timeline-head">
          <p className="track-timeline-title">{event.title || statusLabel(event.status)}</p>
          <p className="track-timeline-time">{formatDate(event.eventAt)}</p>
        </div>
        <p className="track-timeline-meta">{[event.locationName, statusLabel(event.status)].filter(Boolean).join(' · ')}</p>
        {event.description && <p className="track-timeline-copy">{event.description}</p>}
        {event.locationAddress && event.locationAddress !== event.locationName && <p className="track-timeline-copy track-timeline-copy--muted">{event.locationAddress}</p>}
      </div>
    </li>;
  })}</ol>;
}

function Progress({ status }: { status: string }) {
  const active = progressIndex(status);
  const terminal = isTerminal(status);
  return <div className="track-progress" aria-label="Shipment progress">
    {PROGRESS_STEPS.map((step, index) => {
      const done = !terminal && index < active;
      const current = !terminal && index === active;
      return <div key={step.key} className={`track-progress-step ${done ? 'is-done' : ''} ${current ? 'is-current' : ''}`}>
        <div className="track-progress-marker" aria-hidden="true">{done ? <CheckCircle2 size={16}/> : <span>{index + 1}</span>}</div>
        <span className="track-progress-label">{step.label}</span>
      </div>;
    })}
  </div>;
}

function ShipmentResult({ shipment }: { shipment: TrackingShipment }) {
  const docUrl = publicApi.trackingDocumentUrl(shipment.trackingReference);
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
  const tone = statusTone(shipment.currentStatus);
  const locations = shipment.transitLocations.filter(l => l.name);

  const overview: Array<[string, string]> = [];
  overview.push(['Current status', statusLabel(shipment.currentStatus)]);
  if (shipment.origin) overview.push(['Origin', shipment.origin]);
  if (shipment.destination) overview.push(['Destination', shipment.destination]);
  overview.push(['Booking date', formatDate(shipment.bookingDate)]);
  overview.push(['Last update', shipment.lastTrackingUpdate ? formatDate(shipment.lastTrackingUpdate) : 'No public updates yet']);
  if (estimated) overview.push(['Estimated delivery', estimated]);

  const packageRows: Array<[string, string]> = [];
  if (shipment.parcelDescription) packageRows.push(['Description', shipment.parcelDescription]);
  if (shipment.parcelType) packageRows.push(['Package type', shipment.parcelType]);
  if (shipment.quantity !== null) packageRows.push(['Quantity', String(shipment.quantity)]);
  if (shipment.weightKg !== null) packageRows.push(['Weight', `${shipment.weightKg} kg`]);
  if (dimensions) packageRows.push(['Dimensions', dimensions]);
  if (shipment.specialHandling) packageRows.push(['Special handling', shipment.specialHandling]);
  if (declared) packageRows.push(['Declared value', declared]);
  if (shipment.customsInfo) packageRows.push(['Customs information', shipment.customsInfo]);

  return <div className="track-result" id="tracking-result">
    <section className="track-card track-card--hero">
      <div className="track-summary-top">
        <div>
          <p className="eyebrow"><span className="eyebrow-dot" />TRACKING REFERENCE</p>
          <h2 className="track-reference">{shipment.trackingReference}</h2>
          <p className="track-route-line">
            <span>{shipment.origin || 'Origin not recorded'}</span>
            <ArrowRight size={16} aria-hidden="true" />
            <span>{shipment.destination || 'Destination not recorded'}</span>
          </p>
        </div>
        <div className="track-summary-actions">
          <div className={`track-status-pill track-status-pill--${tone}`} aria-label={`Current status: ${statusLabel(shipment.currentStatus)}`}>
            {tone === 'good' ? <CheckCircle2 size={16} aria-hidden="true" /> : tone === 'bad' || tone === 'warn' ? <AlertTriangle size={16} aria-hidden="true" /> : <Clock3 size={16} aria-hidden="true" />}
            <span>{statusLabel(shipment.currentStatus)}</span>
          </div>
          <div className="track-doc-actions">
            <a className="button button--outline track-doc-btn" href={docUrl} target="_blank" rel="noreferrer">
              <Printer size={15} aria-hidden="true" /> Print / Download PDF
            </a>
          </div>
        </div>
      </div>

      {isTerminal(shipment.currentStatus) ? (
        <div className={`track-terminal track-terminal--${tone}`}>
          <AlertTriangle size={18} aria-hidden="true" />
          <p>This shipment is currently marked as <strong>{statusLabel(shipment.currentStatus).toLowerCase()}</strong>. Contact GTN for the latest assistance.</p>
        </div>
      ) : <Progress status={shipment.currentStatus} />}

      <div className="track-overview-grid">
        {overview.map(([label, value]) => <div key={label} className="track-overview-item"><span>{label}</span><strong>{value}</strong></div>)}
      </div>
    </section>

    <div className="track-main-grid">
      <section className="track-card">
        <div className="track-card-head">
          <div>
            <p className="eyebrow"><span className="eyebrow-dot" />SHIPMENT JOURNEY</p>
            <h3>Route and tracking history</h3>
          </div>
        </div>

        <div className="track-route-band">
          <div className="track-route-point">
            <span className="track-route-label">Origin</span>
            <strong>{shipment.origin || 'Not recorded'}</strong>
          </div>
          <div className="track-route-connector" aria-hidden="true"><span /><Route size={16} /><span /></div>
          <div className="track-route-point track-route-point--end">
            <span className="track-route-label">Destination</span>
            <strong>{shipment.destination || 'Not recorded'}</strong>
          </div>
        </div>

        {locations.length > 0 && <div className="track-locations">
          <p className="track-subhead">Recorded locations</p>
          <ul>{locations.map(location => <li key={`${location.name}-${location.address || ''}`}><MapPin size={14} aria-hidden="true" /><span>{location.name}{location.address && location.address !== location.name ? <small>{location.address}</small> : null}</span></li>)}</ul>
        </div>}

        <TrackingMap shipment={shipment} />

        <div className="track-history-block">
          <p className="track-subhead">Tracking updates</p>
          <Timeline events={shipment.timeline} currentStatus={shipment.currentStatus} />
        </div>
        <p className="track-caveat">Locations and times reflect tracking updates published by the GTN team. This is not live GPS tracking.</p>
      </section>

      <div className="track-side-stack">
        <section className="track-card">
          <p className="eyebrow"><span className="eyebrow-dot" />PACKAGE DETAILS</p>
          <h3>Shipment contents</h3>
          {packageRows.length ? <dl className="track-details">{packageRows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl> : <p className="track-muted">Package details have not been published for this shipment.</p>}
        </section>

        <PartyCard title="SENDER" party={shipment.sender} />
        <PartyCard title="RECEIVER" party={shipment.receiver} />

        <section className="track-card">
          <p className="eyebrow"><span className="eyebrow-dot" />TRACKING DOCUMENT</p>
          <h3>Share or print</h3>
          <p className="track-muted">Download the official GTN tracking document with a scannable QR code to share with the receiver.</p>
          <div className="track-doc-actions track-doc-actions--stack">
            <a className="button button--outline track-doc-btn" href={docUrl} target="_blank" rel="noreferrer"><Download size={15} aria-hidden="true" /> Download tracking document</a>
            <button type="button" className="button button--ghost track-doc-btn" onClick={() => { void navigator.clipboard?.writeText(window.location.href); }}>
              <Copy size={15} aria-hidden="true" /> Copy tracking link
            </button>
          </div>
          <p className="track-muted" style={{ marginTop: '0.75rem', fontSize: '0.8rem' }}>The QR code on the PDF opens this live tracking page.</p>
        </section>

        <section className="track-card track-card--note">
          <p className="eyebrow"><span className="eyebrow-dot" />NEED HELP?</p>
          <h3>Questions about this shipment</h3>
          <p className="track-muted">If you need more detail or assistance with delivery arrangements, our team can help.</p>
          <Link className="button button--outline track-contact-link" to="/contact">Contact GTN</Link>
        </section>
      </div>
    </div>
  </div>;
}

export function TrackingPage() {
  const [params, setParams] = useSearchParams();
  const initial = (params.get('tracking') || '').trim();
  const [reference, setReference] = useState(initial);

  useEffect(() => { setReference(initial); }, [initial]);
  const [shipment, setShipment] = useState<TrackingShipment | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [searched, setSearched] = useState(Boolean(initial));
  const resultRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const run = async (value: string) => {
    const ref = value.trim();
    setSearched(true);
    if (!ref) {
      setError('Enter a tracking reference to continue.');
      setShipment(null);
      setNotFound(false);
      inputRef.current?.focus();
      return;
    }
    setLoading(true);
    setError('');
    setNotFound(false);
    try {
      const body = await publicApi.tracking(ref);
      setShipment(body.shipment);
      window.setTimeout(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
    } catch (err) {
      setShipment(null);
      if (err instanceof PublicApiError && err.status === 404) {
        setNotFound(true);
        setError(err.message || 'No shipment was found for that tracking reference.');
      } else {
        setError(err instanceof PublicApiError ? err.message : 'Tracking is unavailable right now. Please try again shortly.');
      }
    } finally {
      setLoading(false);
    }
  };

  const lastAutoRun = useRef('');
  useEffect(() => {
    if (!initial || lastAutoRun.current === initial) return;
    lastAutoRun.current = initial;
    void run(initial);
  }, [initial]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const ref = reference.trim();
    const next = new URLSearchParams(params);
    if (ref) next.set('tracking', ref); else next.delete('tracking');
    setParams(next);
    void run(ref);
  };

  const showInitial = !loading && !error && !shipment && !searched;

  return <>
    <SEO title="Track a Shipment | Global Transport Network" description="Track a Global Transport Network shipment. Enter your GTN tracking reference to see shipment status, route, package details and published tracking updates." path="/track" />
    <section className="page-hero track-hero">
      <div className="container track-hero-inner">
        <div className="track-hero-copy">
          <p className="eyebrow"><span className="eyebrow-dot" />SHIPMENT TRACKING</p>
          <h1>Track your shipment.</h1>
          <p>Enter your GTN tracking reference to view the latest published status, route and shipment details.</p>
          <form className="track-form" onSubmit={onSubmit} noValidate>
            <label htmlFor="tracking-reference" className="track-label">Tracking reference</label>
            <div className="track-form-row">
              <div className="track-input-wrap">
                <Search size={18} className="track-input-icon" aria-hidden="true" />
                <input ref={inputRef} id="tracking-reference" className="track-input" value={reference} onChange={event => { setReference(event.target.value); if (error) { setError(''); setNotFound(false); } }} placeholder="e.g. GTN-XXXXXXXX" autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-describedby="tracking-help" />
              </div>
              <button className="button button--primary track-submit" type="submit" disabled={loading}>{loading ? 'Tracking…' : 'Track shipment'}</button>
            </div>
            <p id="tracking-help" className="track-help">Use the reference provided by the GTN team. Only publicly shared shipment updates are shown.</p>
          </form>
        </div>
        <div className="track-hero-aside" aria-hidden="true">
          <div className="track-hero-aside-card">
            <div className="track-hero-aside-icon"><Package size={22} /></div>
            <p className="track-hero-aside-kicker">Shipment visibility</p>
            <h2>Clear updates, one reference.</h2>
            <ul className="track-hero-aside-list">
              <li><ShieldCheck size={15} />Published status and milestones</li>
              <li><Route size={15} />Origin, destination and route details</li>
              <li><Clock3 size={15} />Latest update time when available</li>
            </ul>
          </div>
        </div>
      </div>
    </section>

    <section className="section track-section">
      <div className="container">
        <div aria-live="polite" aria-atomic="true">
          {loading && <div className="track-state"><span className="track-spinner" aria-hidden="true" /><div><p className="track-state-title">Looking up your shipment</p><p className="track-muted">Checking the latest published tracking information.</p></div></div>}
          {!loading && error && <div className={`track-state ${notFound ? 'track-state--warn' : 'track-state--error'}`}>
            {notFound ? <CircleDashed size={24} aria-hidden="true" /> : <AlertTriangle size={24} aria-hidden="true" />}
            <div>
              <p className="track-state-title">{notFound ? 'No shipment found' : 'Unable to load tracking'}</p>
              <p className="track-muted">{error}</p>
              <div className="track-state-actions">
                {!notFound && <button type="button" className="button button--primary" onClick={() => void run(reference)}>Try again</button>}
                <Link className="button button--outline" to="/contact">Contact GTN</Link>
              </div>
            </div>
          </div>}
          {showInitial && <div className="track-state track-state--initial">
            <Package size={24} aria-hidden="true" />
            <div>
              <p className="track-state-title">Enter a tracking reference</p>
              <p className="track-muted">Your shipment status, route and published updates will appear here.</p>
            </div>
          </div>}
        </div>
        <div ref={resultRef}>{!loading && shipment && <ShipmentResult shipment={shipment} />}</div>
      </div>
    </section>
  </>;
}
