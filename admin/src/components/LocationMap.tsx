import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface MapConfig { tileUrl: string; attribution: string; defaultLat: number | null; defaultLng: number | null; defaultZoom: number }

const FALLBACK: MapConfig = {
  tileUrl: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '&copy; OpenStreetMap contributors',
  defaultLat: null,
  defaultLng: null,
  defaultZoom: 2,
};

const markerIcon = L.divIcon({
  className: 'gtn-marker',
  html: '<span></span>',
  iconSize: [20, 20],
  iconAnchor: [10, 10],
});

let cachedConfig: MapConfig | null = null;

export function LocationMap({ latitude, longitude, onChange, height = 280 }: { latitude: string; longitude: string; onChange: (lat: string, lng: string) => void; height?: number }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const [config, setConfig] = useState<MapConfig>(cachedConfig || FALLBACK);

  useEffect(() => {
    if (cachedConfig) return;
    let alive = true;
    fetch('/api/public/map-config', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => {
        if (!alive || !cfg) return;
        cachedConfig = cfg;
        setConfig(cfg);
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, { scrollWheelZoom: true }).setView([20, 0], config.defaultZoom || 2);
    L.tileLayer(config.tileUrl, { attribution: config.attribution, maxZoom: 19 }).addTo(map);
    map.on('click', (e: L.LeafletMouseEvent) => {
      const lat = e.latlng.lat.toFixed(6);
      const lng = e.latlng.lng.toFixed(6);
      onChangeRef.current(lat, lng);
    });
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [config]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const lat = Number(latitude);
    const lng = Number(longitude);
    const valid = latitude !== '' && longitude !== '' && Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);
    if (markerRef.current) {
      markerRef.current.remove();
      markerRef.current = null;
    }
    if (valid) {
      markerRef.current = L.marker([lat, lng], { icon: markerIcon }).addTo(map);
      map.setView([lat, lng], Math.max(map.getZoom(), 6));
    }
  }, [latitude, longitude]);

  const clear = () => {
    onChangeRef.current('', '');
    if (markerRef.current) {
      markerRef.current.remove();
      markerRef.current = null;
    }
  };

  return (
    <div className="map-field">
      <div className="map-canvas" ref={containerRef} style={{ height }} />
      <div className="map-foot">
        <span className="muted small">Click the map to set a location, or enter coordinates below.</span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={clear} disabled={!latitude && !longitude}>Clear pin</button>
      </div>
    </div>
  );
}
