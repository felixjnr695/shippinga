import {useState, type FormEvent} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {ArrowDown,ArrowUpRight,Radio,ShieldCheck,ScanLine,Route,Search,Package,MapPin,Clock3} from 'lucide-react';
import {Button} from '../../components/common/Button';
import {SectionHeading} from '../../components/common/SectionHeading';
import {Reveal} from '../../components/common/Reveal';
import {services} from '../../data/services';
import {fleet} from '../../data/fleet';
import {media} from '../../config/media';
import {FilmMedia} from '../../components/common/FilmMedia';
import {CinematicHero} from '../../components/common/CinematicHero';
import {ServiceMotion} from '../../components/common/ServiceMotion';
import {OperationsPulse} from '../../components/common/OperationsPulse';
import {NetworkMap} from '../../components/common/NetworkMap';
export function Hero(){return <section className="hero" id="top"><div className="hero-visual"><CinematicHero/><div className="hero-visual-shade"/></div><div className="hero-content container"><div className="hero-copy"><p className="eyebrow">INTERNATIONAL FREIGHT <span className="eyebrow-divider">/</span> COORDINATED</p><h1>One shipment.<br/><em>One journey.</em></h1><p className="hero-description">International freight and logistics, coordinated across air, ocean and road — with care, clarity and continuity from origin to destination.</p><div className="hero-buttons"><Button to="/quote">Request a Quote</Button><Button to="/track" variant="outline">Track a Shipment</Button></div></div></div><div className="hero-bottom container"><span>GTN <span className="hero-separator">—</span> GLOBAL TRANSPORT NETWORK</span><a href="#journey" className="scroll-cue">EXPLORE <ArrowDown size={15}/></a></div></section>}

export function HomeTracking(){
  const navigate=useNavigate();
  const [value,setValue]=useState('');
  const [error,setError]=useState('');
  const [submitting,setSubmitting]=useState(false);
  const submit=(e:FormEvent)=>{
    e.preventDefault();
    const ref=value.trim();
    if(!ref){setError('Enter a tracking reference to continue.');return;}
    setError('');
    setSubmitting(true);
    navigate(`/track?tracking=${encodeURIComponent(ref)}`);
  };
  return <section className="home-track" aria-labelledby="home-track-title">
    <div className="container home-track-shell">
      <div className="home-track-copy">
        <p className="eyebrow"><span className="eyebrow-dot"/>SHIPMENT VISIBILITY</p>
        <h2 id="home-track-title">Track your <em>shipment.</em></h2>
        <p className="home-track-lead">Enter your GTN tracking reference to see the latest published status, route and shipment details.</p>
        <div className="home-track-points" aria-hidden="true">
          <span><Package size={15}/>Live status</span>
          <span><MapPin size={15}/>Route visibility</span>
          <span><Clock3 size={15}/>Published updates</span>
        </div>
      </div>
      <div className="home-track-panel">
        <form className="home-track-form" onSubmit={submit} noValidate>
          <label className="home-track-label" htmlFor="home-tracking-reference">Tracking reference</label>
          <div className="home-track-row">
            <div className="home-track-input-wrap">
              <Search size={18} className="home-track-input-icon" aria-hidden="true"/>
              <input id="home-tracking-reference" className="home-track-input" value={value} onChange={e=>{setValue(e.target.value); if(error) setError('');}} placeholder="e.g. GTN-XXXXXXXX" autoComplete="off" autoCapitalize="characters" spellCheck={false} inputMode="text" aria-describedby={error?'home-track-error':'home-track-help'} aria-invalid={Boolean(error)}/>
            </div>
            <button className="button button--primary home-track-submit" type="submit" disabled={submitting}>
              {submitting?'Opening…':<>Track shipment <ArrowUpRight size={16} aria-hidden="true"/></>}
            </button>
          </div>
          <div className="home-track-meta">
            {error ? <p id="home-track-error" className="home-track-feedback home-track-feedback--error" role="alert">{error}</p>
              : <p id="home-track-help" className="home-track-feedback">Use the reference shared by the GTN team. You can also <Link to="/track">open the tracking page</Link>.</p>}
          </div>
        </form>
      </div>
    </div>
  </section>;
}
export function Journey(){return <section className="section journey" id="journey"><div className="container"><Reveal><div className="journey-intro"><p className="eyebrow">THE JOURNEY</p><h2>From first handoff<br/><em>to final delivery.</em></h2><p>Planning, documentation, transport and communication connected across every stage.</p></div></Reveal></div><div className="film-frame"><FilmMedia/><div className="film-overlay"><span>01 / THE JOURNEY</span><span>ORIGIN → DESTINATION</span></div><div className="film-bottom"><h3>Every movement<br/>stays connected.</h3></div></div><div className="container"><div className="journey-steps">{['PLAN','PREPARE','MOVE','CONNECT','DELIVER'].map((item,i)=><div key={item}><span>0{i+1}</span><p>{item}</p></div>)}</div></div></section>}
export function InternationalJourney(){return <section className="global-journey" aria-labelledby="global-journey-title"><div className="global-journey-photo"><img src={media.delivery.image} alt="Freight being handed over as part of a coordinated shipment journey" width="1600" height="1067" loading="lazy"/></div><div className="container global-journey-content"><p className="eyebrow">INTERNATIONAL FREIGHT</p><h2 id="global-journey-title">Across borders.<br/><em>Handled as one journey.</em></h2><p>GTN coordinates freight and logistics across borders with careful planning, clear handoffs and continuity from origin to destination.</p><Button to="/services" variant="outline">How We Work</Button></div></section>}
export function FleetPreview(){const [selected,setSelected]=useState(0);const vehicle=fleet[selected];return <section className="section fleet-section"><div className="container"><Reveal><div className="section-top"><SectionHeading eyebrow="TRANSPORT MODES" title={<>Air, ocean and road.<br/><em>Connected as one plan.</em></>} copy="Mode selection follows the cargo, timing and route — not a one-size template."/><Button to="/fleet" variant="text">Explore freight modes</Button></div></Reveal><div className="fleet-editorial"><div className="fleet-editorial-image"><img key={vehicle.image} src={vehicle.image} srcSet={`${vehicle.imageSmall} 768w, ${vehicle.image} 1600w`} sizes="(max-width: 640px) 100vw, (max-width: 1024px) 90vw, 65vw" alt={`${vehicle.name} — illustrative freight image`} width="1600" height="1067" loading="eager" decoding="async"/></div><div className="fleet-editorial-panel"><div className="fleet-selector" role="group" aria-label="Choose a transport mode">{fleet.map((item,i)=><button key={item.name} className={i===selected?'active':''} aria-pressed={i===selected} onClick={()=>setSelected(i)}><span>{String(i+1).padStart(2,'0')}</span>{item.name}<ArrowUpRight size={16}/></button>)}</div><div className="fleet-selected" aria-live="polite"><span>{vehicle.category.toUpperCase()} / {vehicle.power.toUpperCase()}</span><h3>{vehicle.name}</h3><p>{vehicle.description}</p><small>BEST FOR · {vehicle.use.toUpperCase()}</small></div></div></div></div></section>}
export function Stats(){const capabilities=[['Air, Ocean & Road','Connected modes'],['Cross-Border','Coordination'],['One Journey','Origin to destination'],['Clear','Communication']];return <section className="stats-section"><div className="container"><p className="eyebrow"><span className="eyebrow-dot"/>HOW WE WORK</p><div className="stats-grid">{capabilities.map(([value,label],i)=><div className="stat stat--text" key={label}><span>0{i+1}</span><strong>{value}</strong><p>{label}</p></div>)}</div></div></section>}
export function Operations(){const labels=['Shipment planning','Document readiness','Milestone updates','Responsible handoffs'];return <section className="section operations"><img className="operations-background" src={media.operations.center} alt="" loading="lazy" width="1600" height="1067"/><div className="container operations-grid"><Reveal><div className="operations-copy"><SectionHeading eyebrow="OPERATIONAL CLARITY" title={<>Every handoff.<br/><em>Coordinated with care.</em></>} copy="Planning and communication keep shipments connected across modes, borders and partners."/><div className="feature-list"><p><Radio/> Shipment planning</p><p><Route/> Route oversight</p><p><ShieldCheck/> Document readiness</p><p><ScanLine/> Milestone updates</p></div></div></Reveal><Reveal><div className="dashboard"><div className="dashboard-header"><span><i/> GTN / OPERATIONS</span><OperationsPulse/></div><div className="dashboard-main"><div className="dashboard-map"><div className="dashboard-route route-a"/><div className="dashboard-route route-b"/><span className="dash-pin pin-a"/><span className="dash-pin pin-b"/><span className="dash-pin pin-c"/><span className="dash-pin pin-d"/><div className="dashboard-map-label">NETWORK OVERVIEW <span>↗</span></div></div><div className="dashboard-panel"><div className="dashboard-panel-title">JOURNEY PROGRESS <span>•••</span></div>{['Shipment confirmed','Documents aligned','In transit','Delivery confirmed'].map((item,i)=><div className="dash-progress" key={item}><span className={i<3?'complete':''}>{i<3?'✓':i+1}</span><div>{item}<small>{i<3?'Stage represented':'Next stage'}</small></div></div>)}</div></div><div className="dashboard-footer">{labels.map((label,i)=><div key={label}><span>0{i+1}</span><p>{label}</p><i/></div>)}</div></div></Reveal></div></section>}
export function ServicesPreview(){return <section className="section services-preview"><div className="container"><Reveal><div className="section-top"><SectionHeading eyebrow="WHAT WE DO" title={<>Logistics services,<br/><em>connected end to end.</em></>} copy="Every service works on its own or as part of one coordinated journey."/><Button to="/services" variant="text">All services</Button></div></Reveal><div className="service-grid">{services.slice(0,4).map(service=><Link to={`/services#${service.id}`} className="service-card" key={service.id}><span className="service-index">{service.index}</span><div><h3>{service.title}</h3><p>{service.description}</p></div><ServiceMotion id={service.id}/><ArrowUpRight size={20}/></Link>)}</div></div></section>}
export function Sustainability(){return <section className="section sustainability"><div className="container sustainability-grid"><Reveal><div><p className="eyebrow lime">CARE IN EVERY HANDOFF</p><h2>Handled with care.<br/><em>Moved with clarity.</em></h2><p className="section-copy">Cargo, documents and timing are treated as connected parts of one journey, with attention to the details that shape the outcome.</p><Button to="/about" variant="outline">How We Work</Button></div></Reveal><div className="ev-visual"><img src={media.care.image} alt="Freight documents and cargo prepared for shipment" width="1600" height="1067" loading="lazy" decoding="async"/><div className="ev-energy-line"/><div className="ev-technical">RESPONSIBLE HANDLING <span>GTN / COORDINATED FREIGHT</span></div></div></div></section>}
export function CoveragePreview(){return <section className="section coverage-preview"><div className="container"><Reveal><div className="section-top"><SectionHeading eyebrow="COVERAGE" title={<>Coverage confirmed<br/><em>for your shipment.</em></>} copy="Routes, modes and partners depend on the shipment. Share your origin, destination and cargo details so we can confirm the right plan."/><Button to="/coverage" variant="text">Explore coverage</Button></div></Reveal><div className="near-network"><NetworkMap/></div><p className="data-note">Illustrative network. Coverage and routing are confirmed per shipment.</p></div></section>}
export function AboutPreview(){return <section className="section about-preview"><div className="container about-preview-grid"><Reveal><div><p className="eyebrow">WHO WE ARE</p><h2>Logistics is a network.<br/><em>We keep it connected.</em></h2><p className="section-copy">Global Transport Network coordinates freight and logistics across borders. We bring planning, transport, documentation and communication together so shipments move with care and continuity.</p><Button to="/about" variant="text">Our Story</Button></div></Reveal><div className="about-visual"><img src={media.about.image} alt="Warehouse team preparing freight for onward movement" width="1600" height="1067" loading="lazy"/><span>PLANNING / HANDOFFS / PROGRESS</span></div></div></section>}
