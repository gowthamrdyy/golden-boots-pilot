import { useEffect, useState, type ReactNode } from 'react';
import login from './login.html?raw';
import { createUserWithEmailAndPassword, updateProfile, sendPasswordResetEmail, sendEmailVerification, onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import { firebaseAuth } from '../lib/firebase';
import { useRouter, type AppRoute } from '../lib/routerContext';
import { FirebaseRoleContext, type FirebaseRole } from '../lib/firebaseRole';

type AuthView = { user: User; role: FirebaseRole } | null;

const HOME_BY_ROLE: Record<FirebaseRole, AppRoute> = {
  parent: '/parent',
  tutor: '/tutor',
  student: '/student',
  admin: '/control-center',
};

function routeAllowedForRole(role: FirebaseRole, route: AppRoute): boolean {
  if (role === 'parent') return route === '/parent';
  if (role === 'tutor') return route === '/tutor';
  if (role === 'student') return route === '/student';
  return ['/', '/control-center', '/control-center/pitch', '/coach-assessment'].includes(route);
}

export function FirebaseAuthGate({ children }: { children: ReactNode }) {
  const { route, navigate } = useRouter();
  const [view, setView] = useState<AuthView>(null);
  const [ready, setReady] = useState(!firebaseAuth);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const authClient = firebaseAuth;
    if (!authClient) return;
    return onAuthStateChanged(authClient, (user) => {
      void (async () => {
        if (!user) {
          setView(null);
        } else {
          const token = await user.getIdTokenResult();
          const candidate: unknown = token.claims.app_role ?? token.claims.role;
          const role = typeof candidate === 'string' ? candidate : '';
          setView({ user, role: role as FirebaseRole });
        }
        setReady(true);
      })();
    });
  }, []);

  useEffect(() => {
    if (view && ['parent', 'tutor', 'student', 'admin'].includes(view.role) && !routeAllowedForRole(view.role, route)) {
      navigate(HOME_BY_ROLE[view.role]);
    }
  }, [navigate, route, view]);

  if (!firebaseAuth) return <>{children}</>;
  if (!ready) return <div className="p-8 text-center text-on-surface-variant">Loading secure sign-in…</div>;

  const authClient = firebaseAuth;
  if (!view) return <iframe title="Golden Boots Academy sign in" className="block w-full h-dvh border-0" srcDoc={login}
    onLoad={event => {
      const doc = event.currentTarget.contentDocument;
      if (!doc) return;
      const field = (id:string) => (doc.getElementById(id) as HTMLInputElement).value;
      doc.querySelectorAll('form').forEach(form => {
        const button = form.querySelector('button[type=submit]') as HTMLButtonElement;
        button.disabled = false;
        form.onsubmit = async e => {
          e.preventDefault();
          const status = form.querySelector('[role=status]') as HTMLElement;
          status.classList.add('is-visible');
          status.textContent = 'Please wait…';
          button.disabled = true;
          try {
            if (form.id === 'forgot-form') {
              await sendPasswordResetEmail(authClient, field('forgot-email').trim());
              status.textContent = 'Check your inbox for a reset link if your account exists.';
            } else if (form.id === 'register-form') {
              const name = field('reg-name').trim();
              if (name.length < 2 || name.length > 100 || field('reg-password').length < 8) {
                status.textContent = 'Enter your name and at least eight password characters.';
                return;
              }
              const {user} = await createUserWithEmailAndPassword(authClient,field('reg-email').trim(),field('reg-password'));
              await updateProfile(user,{displayName:name});
              await sendEmailVerification(user);
              setError('Check your email and open the verification link. Then continue here.');
            } else {
              await signInWithEmailAndPassword(authClient,field('signin-email').trim(),field('signin-password'));
            }
          } catch {
            status.textContent = 'Unable to continue. Check your details or reset your password.';
            if (authClient.currentUser) setError('Please request a new verification link.');
          } finally { button.disabled = false; }
        };
      });
    }} />;

  if (!['parent', 'tutor', 'student', 'admin'].includes(view.role)) {
    return (
      <main className="mx-auto my-12 max-w-xl rounded-2xl border border-outline-variant bg-surface-container p-6">
        <h1 className="text-xl font-semibold">Finish account setup</h1>
        <p className="my-4">Students and tutors need an academy assignment. Parents can verify their email and start a new family profile below. Existing families should contact the academy to link their records.</p>
        <button disabled={busy} className="underline" onClick={() => { void (async () => {
          try { await sendEmailVerification(view.user); setError('Verification link sent.'); }
          catch { setError('Try sending again later.'); }
        })(); }}>Resend verification email</button>
        <form className="grid gap-4 my-5" onSubmit={event => { void (async () => {
          event.preventDefault();
          const name = new FormData(event.currentTarget).get('name');
          setBusy(true);
          try {
            await view.user.reload();
            if (!view.user.emailVerified) { setError('Verify your email first.'); return; }
            const response = await fetch('/api/enroll-parent',{method:'POST', headers:{
              Authorization:'Bearer ' + await view.user.getIdToken(true),'Content-Type':'application/json'
            },body:JSON.stringify({name,consent:true})});
            if (!response.ok) throw new Error();
            await view.user.getIdToken(true);
            window.location.replace('/parent');
          } catch {setError('Could not start this family profile. Ask the academy to check your account.');}
          finally {setBusy(false);}
        })(); }}>
          <input required minLength={2} maxLength={100} defaultValue={view.user.displayName ?? ''} name="name" placeholder="Parent name" className="border rounded-lg p-3"/>
          <label><input type="checkbox" required /> I am the parent or guardian and consent to storing my family profile for tutoring and football planning.</label>
          <button disabled={busy} className="bg-primary text-on-primary rounded-full p-3">Create family profile</button>
        </form>
        <p role="status">{error}</p>
        <button className="mt-5 rounded-lg border border-outline-variant px-4 py-2" onClick={() => { void signOut(authClient); }}>Sign out</button>
      </main>
    );
  }

  if (!routeAllowedForRole(view.role, route)) {
    return <div className="p-8 text-center text-on-surface-variant">Opening your role-specific workspace…</div>;
  }

  return (
    <FirebaseRoleContext.Provider value={view.role}>
      <div className="identity flex items-center justify-end gap-3 border-b border-outline-variant px-4 py-2 text-xs text-on-surface-variant">
        <span>{view.user.email} · {view.role}</span>
        <button className="underline" onClick={() => { void signOut(authClient); }}>Sign out</button>
      </div>
      {children}
    </FirebaseRoleContext.Provider>
  );
}
