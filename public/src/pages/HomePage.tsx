import {useRef} from 'react';
import {SEO} from '../components/common/SEO';
import {HomeScrollMotion} from '../components/common/HomeScrollMotion';
import {Hero,HomeTracking,Journey,InternationalJourney,FleetPreview,Stats,Operations,ServicesPreview,Sustainability,CoveragePreview,AboutPreview} from '../sections/home/HomeSections';
export default function HomePage(){const root=useRef<HTMLDivElement>(null);return <div ref={root}><SEO title="Global Transport Network | International Freight & Logistics" description="Global Transport Network coordinates international freight and logistics as one connected journey. Air, ocean, road, customs coordination and warehousing." path="/"/><HomeScrollMotion root={root}/><Hero/><HomeTracking/><Journey/><InternationalJourney/><FleetPreview/><Stats/><Operations/><ServicesPreview/><Sustainability/><CoveragePreview/><AboutPreview/></div>}
