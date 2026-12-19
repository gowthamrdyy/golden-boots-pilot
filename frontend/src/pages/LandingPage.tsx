import { AcademyHero } from '../components/ui/AcademyHero';
import { AppLink } from '../lib/router';
import { firebaseAuthEnabled } from '../lib/firebase';
import type { AppRoute } from '../lib/routerContext';

const destinations: [AppRoute,string,string][]=[
 ['/control-center','Accounts and classes','Create logins, connect families and propose tutoring sessions.'],
 ['/coach-assessment','Coach assessments','Review submissions and player performance.'],
 ['/control-center/pitch','Automation activity','Follow the latest background tasks and results.'],
];
export function LandingPage(){
 return <>
  <AcademyHero label="Golden Boots Academy" title="Academy overview" href="#workspaces" action="Explore workspaces">Manage families, tutoring and training from one place.</AcademyHero>
  <section id="workspaces" className="grid gap-4 md:grid-cols-3">
   {destinations.map(([to,title,detail])=><AppLink key={to} to={to} className="rounded-2xl bg-white text-[#07352b] p-6 hover:bg-[#fff2cc]"><h2 className="font-bold text-xl mb-2">{title} ↗</h2><p>{detail}</p></AppLink>)}
  </section>
  {!firebaseAuthEnabled&&<nav className="flex gap-4"><AppLink to="/parent">Parent</AppLink><AppLink to="/student">Student</AppLink><AppLink to="/tutor">Tutor</AppLink></nav>}
 </>;
}
