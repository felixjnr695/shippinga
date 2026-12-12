import {Link} from 'react-router-dom';
import {ArrowUpRight} from 'lucide-react';

export function ContactCta({children,className=''}:{children:React.ReactNode;className?:string}){
  return <Link className={`button button--primary ${className}`} to="/contact"><span>{children}</span><ArrowUpRight size={17} aria-hidden="true"/></Link>;
}
