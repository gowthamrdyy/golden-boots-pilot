import type { ReactNode } from 'react';

export function AcademyHero({label,title,children,href,action}:{label:string;title:string;children:ReactNode;href:string;action:string}){
  return <header className="matchday">
    <div><span>{label}</span><h1>{title}</h1><p>{children}</p>
    <a href={href}>{action} <span aria-hidden="true">↗</span></a></div>
  </header>;
}
