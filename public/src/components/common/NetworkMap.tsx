export function NetworkMap(){return <div className="network-map">
  <div className="map-grid"/>
  <svg viewBox="0 0 1000 530" className="network-outline" aria-hidden="true">
    <path d="M70 168 Q 150 92 272 118 T 456 204 Q 444 298 350 334 T 132 300 Q 54 238 70 168 Z" fill="#102f4d" stroke="#53718b" strokeWidth="2"/>
    <path d="M510 96 Q 642 58 786 132 T 930 266 Q 914 388 772 424 T 536 342 Q 482 220 510 96 Z" fill="#102f4d" stroke="#53718b" strokeWidth="2"/>
    <path d="M130 372 Q 246 330 376 392 T 566 486 Q 468 526 338 506 T 110 438 Q 98 396 130 372 Z" fill="#102f4d" stroke="#53718b" strokeWidth="2"/>
    <path d="M232 220 C 356 152, 502 186, 622 142 S 822 168, 902 250 M188 408 C 344 348, 470 442, 650 398 S 846 420, 944 366" fill="none" stroke="#7ea7c4" strokeOpacity=".42" strokeWidth="2" strokeDasharray="7 8"/>
    <circle cx="232" cy="220" r="8" fill="#2E7C8C" stroke="#FBFAF7" strokeWidth="2"/>
    <circle cx="902" cy="250" r="8" fill="#E4573D" stroke="#FBFAF7" strokeWidth="2"/>
    <circle cx="650" cy="398" r="8" fill="#2E7C8C" stroke="#FBFAF7" strokeWidth="2"/>
  </svg>
  <div className="map-label map-label--west">ORIGIN</div>
  <div className="map-label map-label--east">DESTINATION</div>
  <div className="map-caption">Illustrative network · coverage confirmed per shipment</div>
</div>}
