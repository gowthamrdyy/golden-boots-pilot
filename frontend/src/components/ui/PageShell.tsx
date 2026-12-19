import { useContext, useState, type ReactNode } from 'react';
import { FirebaseRoleContext } from '../../lib/firebaseRole';
import { AppLink } from '../../lib/router';
import { useRouter, type AppRoute } from '../../lib/routerContext';
import { firebaseAuthEnabled } from '../../lib/firebase';

interface NavItem {
  to: AppRoute;
  label: string;
  icon: string;
}

const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Overview', icon: 'home' },
  { to: '/parent', label: 'Parent Dashboard', icon: 'family_restroom' },
  { to: '/tutor', label: 'Tutor Dashboard', icon: 'school' },
  { to: '/student', label: 'Student Dashboard', icon: 'sports_soccer' },
  { to: '/control-center', label: 'Agent Control Center', icon: 'smart_toy' },
  { to: '/control-center/pitch', label: 'Matchday Agent Pitch', icon: 'stadium' },
  { to: '/coach-assessment', label: 'Coach Assessment', icon: 'sports' },
];

const PAGE_HEADER_META: Record<AppRoute, { title: string; subtitle: string }> = {
  '/': {
    title: 'Golden Boots Overview',
    subtitle: 'Parent-led 5-agent coordination for student-athletes in grades 6–12',
  },
  '/parent': {
    title: 'Family dashboard',
    subtitle: 'Plan tutoring, approve bookings and follow progress around training.',
  },
  '/tutor': {
    title: 'Teaching schedule',
    subtitle: 'Your approved classes and assigned players',
  },
  '/student': {
    title: 'Player Dashboard',
    subtitle: 'Your learning progress, approved classes, and football guidance',
  },
  '/control-center': {
    title: 'Agent Control Center',
    subtitle: 'Interactive squad telemetry, live handoff inspector, and audit logs',
  },
  '/control-center/pitch': {
    title: 'Matchday Agent Pitch',
    subtitle: 'Tap any squad agent on the pitch to inspect live passes, scores, and safety checks',
  },
  '/coach-assessment': {
    title: 'Coach Assessment',
    subtitle: 'Post-class assessment submissions, player performance, and Apps Script automation',
  },
};

export function PageShell({ children }: { children: ReactNode }) {
  const { route } = useRouter();
  const role = useContext(FirebaseRoleContext);
  const [mobileOpen, setMobileOpen] = useState(false);
  const meta = PAGE_HEADER_META[route];
  const visibleNavItems = role === 'parent'
    ? NAV_ITEMS.filter((item) => item.to === '/parent')
    : role === 'tutor'
      ? NAV_ITEMS.filter((item) => item.to === '/tutor')
      : role === 'student'
        ? NAV_ITEMS.filter((item) => item.to === '/student')
        : role === 'admin'
          ? NAV_ITEMS.filter((item) => item.to === '/' || item.to.startsWith('/control-center') || item.to === '/coach-assessment')
          : NAV_ITEMS;

  if (role && role !== 'admin') {
    const links: [string,string][] = role==='parent' ? [['home','Home'],['classes','Classes'],['approval-card','Tutor approval'],['progress','Progress'],['football','Football']] :
      role==='student' ? [['home','Home'],['classes','Classes'],['football','Football'],['progress','Progress']] : [['home','Home'],['classes','Classes'],['students','Students']];
    return <div className={"family "+role} id="home">
      <header><strong><i>GB</i> Golden Boots</strong><span>{meta.title}</span></header>
      <main>{children}</main>
      <nav aria-label="Dashboard sections">{links.map(([id,title])=><a key={id} href={'#'+id}>{title}</a>)}</nav>
    </div>;
  }
  return (
    <div className="academy flex min-h-dvh flex-col bg-surface text-on-surface lg:flex-row">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Persistent Sidebar (Desktop) */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-outline-variant bg-surface-container-low p-6 lg:flex">
        <div className="flex flex-col gap-8">
          <AppLink to="/" className="flex items-center gap-2.5 rounded-lg">
            <img
              src="/images/golden-boots-crest.jpg"
              alt="Golden Boots crest"
              width={40}
              height={40}
              className="size-10 shrink-0 rounded border border-primary object-cover"
            />
            <div>
              <div className="font-title text-lg font-semibold leading-tight text-on-surface">
                Golden Boots
              </div>
              <div className="font-label text-[11px] font-medium text-on-surface-variant">
                Academy · Grades 6–12
              </div>
            </div>
          </AppLink>

          <nav aria-label="Primary navigation" className="flex flex-col gap-1">
            {visibleNavItems.map((item) => {
              const active = route === item.to;
              return (
                <AppLink
                  key={item.to}
                  to={item.to}
                  className={`flex items-center gap-2.5 rounded-lg px-4 py-2.5 font-label text-sm font-semibold transition-colors duration-150 ${
                    active
                      ? 'border border-outline-variant bg-surface-container-high text-primary'
                      : 'border border-transparent text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                  }`}
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </AppLink>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col gap-1.5 rounded-xl border border-outline-variant bg-surface-container p-4">
          <div className="flex items-center gap-1.5 text-secondary">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              verified_user
            </span>
            <span className="font-label text-xs font-semibold">Family permissions</span>
          </div>
          <p className="font-body text-xs leading-relaxed text-on-surface-variant">
            Parent approval is required before booking.
          </p>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-outline-variant bg-surface-container-low px-6 py-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              aria-label="Toggle navigation"
              aria-expanded={mobileOpen}
              aria-controls="mobile-nav-drawer"
              onClick={() => {
                setMobileOpen((prev) => !prev);
              }}
              className="inline-flex size-9 items-center justify-center rounded-lg border border-outline-variant bg-surface-container text-on-surface lg:hidden"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                {mobileOpen ? 'close' : 'menu'}
              </span>
            </button>
            <div>
              <h1 className="font-headline text-[22px] font-semibold leading-7 text-on-surface">
                {meta.title}
              </h1>
              <p className="font-body text-[13px] text-on-surface-variant">{meta.subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary-container px-3.5 py-1 font-label text-xs font-semibold text-on-secondary-container">
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                check_circle
              </span>
              <span>5 Core Agents</span>
            </span>
            <span className="inline-flex items-center rounded-full border border-outline-variant bg-surface-container px-3.5 py-1 font-label text-xs font-semibold text-on-surface-variant">
              {firebaseAuthEnabled ? 'Firebase sign-in enabled' : 'Synthetic Demo'}
            </span>
            {firebaseAuthEnabled && (
              <span className="inline-flex items-center gap-1 rounded-full border border-outline-variant bg-surface-container px-3.5 py-1 font-label text-xs font-semibold text-on-surface-variant">
                <span className="size-2 rounded-full bg-secondary" aria-hidden="true" />
                Auto-refresh · 10s
              </span>
            )}
          </div>
        </header>

        {/* Mobile Nav Drawer */}
        {mobileOpen && (
          <nav
            id="mobile-nav-drawer"
            aria-label="Mobile navigation"
            className="flex flex-col gap-1 border-b border-outline-variant bg-surface-container p-4 lg:hidden"
          >
            {visibleNavItems.map((item) => {
              const active = route === item.to;
              return (
                <AppLink
                  key={item.to}
                  to={item.to}
                  onClick={() => {
                    setMobileOpen(false);
                  }}
                  className={`flex items-center gap-2.5 rounded-lg px-4 py-2.5 font-label text-sm font-semibold ${
                    active
                      ? 'bg-surface-container-high text-primary'
                      : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
                  }`}
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </AppLink>
              );
            })}
          </nav>
        )}

        <main id="main-content" className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
