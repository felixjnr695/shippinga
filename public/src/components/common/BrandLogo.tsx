export function BrandLogo({tone='white',className=''}:{tone?:'white'|'navy';className?:string}){
  const onLight=tone==='navy';
  const tile=onLight?'#0B1B2B':'#FBFAF7';
  const glyph=onLight?'#FBFAF7':'#0B1B2B';
  const node=onLight?'#FBFAF7':'#0B1B2B';
  return <span className={`brand-logo brand-logo--${tone} ${className}`} role="img" aria-label="Global Transport Network">
    <svg className="brand-logo-mark" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
      <rect width="64" height="64" rx="18" fill={tile}/>
      <circle cx="30" cy="32" r="14.5" fill="none" stroke={glyph} strokeWidth="2.6"/>
      <path d="M30 17.5c-4.2 3.8-6.8 8.8-6.8 14.5s2.6 10.7 6.8 14.5c4.2-3.8 6.8-8.8 6.8-14.5s-2.6-10.7-6.8-14.5Z" fill="none" stroke={glyph} strokeWidth="2.2"/>
      <path d="M16.2 32h27.6" fill="none" stroke={glyph} strokeWidth="2" opacity=".55"/>
      <path d="M14.5 39.5c5.5-1 10.2-3.8 14.2-7.8 4.7-4.7 9.9-7.2 16.8-6.8" fill="none" stroke="#2E7C8C" strokeWidth="2.4" strokeLinecap="round"/>
      <path d="M41.2 21.2l4.8 3.8-5.4 2.7" fill="none" stroke="#2E7C8C" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="14.8" cy="39.3" r="2.3" fill="#E4573D"/>
      <circle cx="45.5" cy="24.9" r="1.8" fill={node}/>
    </svg>
    <span className="brand-logo-word"><strong>GTN</strong><small>Global Transport Network</small></span>
  </span>;
}
