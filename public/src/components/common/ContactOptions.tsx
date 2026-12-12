import {Link} from 'react-router-dom';
import {ArrowUpRight, Mail, Phone, MessageSquare, Search} from 'lucide-react';
import {siteConfig,mailHref,phoneHref} from '../../config/siteConfig';

type Option={title:string;detail:string;href:string;Icon:typeof Mail;external?:boolean};
export function ContactOptions({compact=false}:{compact?:boolean}){
  const email=mailHref();
  const phone=phoneHref();
  const options:Option[]=[
    {title:'Send an enquiry',detail:'Tell us what you need to move',href:'/contact',Icon:MessageSquare},
    {title:'Request a quote',detail:'Share your shipment details',href:'/quote',Icon:Mail},
    ...(email?[{title:'Email GTN',detail:siteConfig.businessEmail,href:email,Icon:Mail}]:[]),
    ...(phone?[{title:'Call GTN',detail:siteConfig.businessPhone,href:phone,Icon:Phone}]:[]),
    {title:'Track a shipment',detail:'Use your GTN tracking reference',href:'/track',Icon:Search},
  ];
  return <div className={`contact-options ${compact?'contact-options--compact':''}`}>
    {options.map(({title,detail,href,Icon,external})=>{
      const content=<><Icon aria-hidden="true"/><span><strong>{title}</strong><small>{detail}</small></span><ArrowUpRight aria-hidden="true" className="contact-option-arrow"/></>;
      return href.startsWith('/')
        ? <Link key={title} to={href} className="contact-option">{content}</Link>
        : <a key={title} href={href} target={external?'_blank':undefined} rel={external?'noopener noreferrer':undefined} className="contact-option">{content}</a>;
    })}
  </div>;
}
