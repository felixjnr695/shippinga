const PATHS: Record<string, string[]> = {
  overview: ['M3 3h7v7H3z', 'M14 3h7v7h-7z', 'M14 14h7v7h-7z', 'M3 14h7v7H3z'],
  shipment: ['M3 7l9-4 9 4-9 4-9-4z', 'M3 7v10l9 4 9-4V7', 'M12 11v10'],
  add: ['M12 5v14', 'M5 12h14'],
  tracking: ['M4 18a2 2 0 100-4 2 2 0 000 4z', 'M20 10a2 2 0 100-4 2 2 0 000 4z', 'M6 16c4 0 4-6 8-6h4'],
  invoice: ['M6 2h9l4 4v16H6z', 'M15 2v5h5', 'M9 12h6', 'M9 16h6', 'M9 8h2'],
  payment: ['M2 6h20v12H2z', 'M2 10h20', 'M6 15h4'],
  receipt: ['M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z', 'M9 8h6', 'M9 12h6'],
  clock: ['M12 21a9 9 0 100-18 9 9 0 000 18z', 'M12 7v5l3 2'],
  quote: ['M4 5h16v10H8l-4 4z', 'M8 9h8', 'M8 12h5'],
  enquiry: ['M21 12a8 8 0 01-11.5 7.2L4 21l1.8-5.5A8 8 0 1121 12z'],
  customers: ['M16 20v-2a4 4 0 00-4-4H7a4 4 0 00-4 4v2', 'M9.5 10a3.5 3.5 0 100-7 3.5 3.5 0 000 7z', 'M21 20v-2a4 4 0 00-3-3.8', 'M16 3.2a4 4 0 010 7.6'],
  team: ['M12 12a4 4 0 100-8 4 4 0 000 8z', 'M4 21v-1a6 6 0 0112 0v1'],
  email: ['M3 5h18v14H3z', 'M3 6l9 7 9-7'],
  activity: ['M3 12h4l2 6 4-14 2 8h6'],
  settings: ['M12 15a3 3 0 100-6 3 3 0 000 6z', 'M19.4 15a1.6 1.6 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.6 1.6 0 00-1.8-.3 1.6 1.6 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.6 1.6 0 00-1-1.5 1.6 1.6 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.6 1.6 0 00.3-1.8 1.6 1.6 0 00-1.5-1H3a2 2 0 110-4h.1a1.6 1.6 0 001.5-1 1.6 1.6 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.6 1.6 0 001.8.3H9a1.6 1.6 0 001-1.5V3a2 2 0 114 0v.1a1.6 1.6 0 001 1.5 1.6 1.6 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.6 1.6 0 00-.3 1.8V9a1.6 1.6 0 001.5 1H21a2 2 0 110 4h-.1a1.6 1.6 0 00-1.5 1z'],
  menu: ['M4 6h16', 'M4 12h16', 'M4 18h16'],
  logout: ['M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4', 'M16 17l5-5-5-5', 'M21 12H9'],
  lock: ['M5 11h14v10H5z', 'M8 11V7a4 4 0 018 0v4'],
  search: ['M11 19a8 8 0 100-16 8 8 0 000 16z', 'M21 21l-4.3-4.3'],
  chevron: ['M9 6l6 6-6 6'],
  sun: ['M12 17a5 5 0 100-10 5 5 0 000 10z', 'M12 1v2', 'M12 21v2', 'M4.2 4.2l1.4 1.4', 'M18.4 18.4l1.4 1.4', 'M1 12h2', 'M21 12h2', 'M4.2 19.8l1.4-1.4', 'M18.4 5.6l1.4-1.4'],
  moon: ['M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z'],
  check: ['M20 6L9 17l-5-5'],
  copy: ['M9 9h10v12H9z', 'M5 15H4a1 1 0 01-1-1V4a1 1 0 011-1h10a1 1 0 011 1v1'],
  download: ['M12 3v12', 'M7 10l5 5 5-5', 'M5 21h14'],
  external: ['M14 3h7v7', 'M21 3l-9 9', 'M19 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h6'],
  back: ['M15 18l-6-6 6-6'],
};

export function Icon({ name, size = 18, className = '' }: { name: keyof typeof PATHS | string; size?: number; className?: string }) {
  const paths = PATHS[name] || PATHS.overview;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {paths.map((d, i) => <path key={i} d={d} />)}
    </svg>
  );
}
