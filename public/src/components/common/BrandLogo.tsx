export function BrandLogo({tone='white',className=''}:{tone?:'white'|'navy';className?:string}){
  const onLight=tone==='navy';
  const tile=onLight?'#0B1B2B':'#FBFAF7';
  const glyph=onLight?'#FBFAF7':'#0B1B2B';
  return <span className={`brand-logo brand-logo--${tone} ${className}`} role="img" aria-label="Global Transport Network">
    <svg className="brand-logo-mark" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
      <rect width="64" height="64" rx="18" fill={tile}/>
      <path d="M18 19h14a13 13 0 1 1 0 26H18V19Z" fill="none" stroke={glyph} strokeWidth="3.4"/>
      <path d="M31 32h14" stroke="#2E7C8C" strokeWidth="3.2" strokeLinecap="round"/>
      <path d="M41 23l7 9-7 9" fill="none" stroke={glyph} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="20" cy="32" r="2.8" fill="#E4573D"/>
      <circle cx="32" cy="19" r="1.7" fill="#2E7C8C"/>
      <circle cx="32" cy="45" r="1.7" fill="#2E7C8C"/>
    </svg>
    <span className="brand-logo-word"><strong>GTN</strong><small>Global Transport Network</small></span>
  </span>;
}
