import { useState, useEffect, useCallback } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import { firebaseAuth } from '../lib/firebase';
import { requestJson } from '../lib/apiClient';
import { useLiveRefresh } from '../lib/useLiveRefresh';
import './directory.css';
type Row = {
  id: string;
  name: string;
  parent?: string;
  eligible?: boolean;
  grade?: number;
  grades?: number[];
};
type Records = {
  players: Row[];
  parents: Row[];
  tutors: Row[];
  sessions: { player: string; tutor: string; status: string; start: string }[];
  linked: string[];
  assignments: { player: string; parent: string; tutor: string }[];
};
const tabs = {
  roster: 'Students & tutors',
  parent: 'Add parent',
  student: 'Student login',
  tutor: 'Add tutor',
  session: 'Schedule classes',
};
type Tab = keyof typeof tabs;
export function Accounts({ coach = false }: { coach?: boolean }) {
  const [tab, set] = useState<Tab>(coach ? 'session' : 'roster');
  const [records, save] = useState<Records>();
  const [id, pick] = useState('');
  const [filter, search] = useState('');
  const [busy, lock] = useState(false);
  const [note, say] = useState('');
  const [failure, fail] = useState('');
  const [invite, send] = useState('');
  const refresh = useCallback(async () => {
    if (!firebaseAuth) return;
    try {
      save(
        await requestJson<Records>(coach ? '/accounts/roster' : '/accounts'),
      );
      fail('');
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Directory unavailable');
    }
  }, [coach]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useLiveRefresh(refresh, coach ? 60000 : 180000);
  if (!firebaseAuth) return null;
  if (!records)
    return (
      <div role="status">
        {failure || 'Loading academy…'}{' '}
        <button onClick={() => void refresh()}>Retry</button>
      </div>
    );
  const r = records;
  const parent = (p: Row) => r.parents.find((x) => x.id === p.parent)?.name;
  const tutor = (p: Row) =>
    r.tutors.find(
      (t) =>
        t.id ===
        r.assignments.find((a) => a.player === p.id && a.parent === p.parent)
          ?.tutor,
    );
  const selected = r.players.find((x) => x.id === id);
  const options = r.players.filter(
    (p) =>
      p.eligible &&
      (tab === 'session'
        ? coach || tutor(p)
        : tab !== 'student' || !r.linked.includes(p.id)),
  );
  function go(t: Tab, key = '') {
    set(t);
    pick(key);
    say('');
    send('');
  }
  async function submit(form: HTMLFormElement) {
    const data = new FormData(form);
    const v = (k: string) => (data.get(k) as string | null)?.trim() ?? '';
    const email = v('email');
    lock(true);
    say('');
    send('');
    try {
      const role = tab === 'roster' ? 'assign' : tab;
      const start = new Date(v('start'));
      const body =
        role === 'session'
          ? {
              role,
              player: id,
              tutor: selected && !coach ? tutor(selected)?.id : undefined,
              weeks: Number(v('weeks')),
              start: start.toISOString(),
              end: new Date(
                +start + Number(v('minutes')) * 60000,
              ).toISOString(),
            }
          : role === 'assign'
            ? {
                role,
                player: id,
                parent: selected?.parent,
                tutor: v('tutor') || null,
              }
            : {
                role,
                email,
                name: v('name'),
                consent: v('consent'),
                player: id,
                parent: selected?.parent,
                subject: v('subject'),
                grades: data.getAll('grades').map(Number),
                link: v('link'),
                day: v('day'),
                time: v('time'),
                zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
              };
      await requestJson('/accounts', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      if (role === 'assign')
        say(
          v('tutor')
            ? 'Tutor assigned. The student now appears in their scheduler.'
            : 'Assignment removed. Existing bookings are unchanged.',
        );
      else if (role === 'session')
        say(
          v('weeks') +
            ' class request(s) saved for ' +
            (selected?.name ?? 'student') +
            '. Waiting for parent approval.',
        );
      else {
        send(email);
        say('Account created. Send the password setup email below.');
      }
      form.reset();
      pick('');
      await refresh();
    } catch (e) {
      say(e instanceof Error ? e.message : 'Save failed. Try again.');
    } finally {
      lock(false);
    }
  }
  const needsPlayer =
    tab === 'session' || tab === 'student' || tab === 'roster';
  return (
    <section className="gbdesk">
      <div className="gbtop">
        <div>
          <small>{coach ? 'TUTOR' : 'ADMIN'} / GOLDEN BOOTS</small>
          <h2>{coach ? 'Plan a class' : 'Academy directory'}</h2>
        </div>
        <span>
          {r.players.length} students{' '}
          {!coach &&
            ' · ' +
              String(r.parents.length) +
              ' parents · ' +
              String(r.tutors.length) +
              ' tutors'}
        </span>
      </div>
      {!coach && (
        <div className="gbtabs">
          {(Object.keys(tabs) as Tab[]).map((t) => (
            <button
              disabled={busy}
              key={t}
              aria-pressed={tab === t}
              onClick={() => { go(t); }}
            >
              {tabs[t]}
            </button>
          ))}
        </div>
      )}
      <div className="gbpad">
        {(note || failure) && (
          <div role="status">
            {failure || note}{' '}
            {invite && (
              <button
                type="button"
                onClick={() => {
                  if (firebaseAuth)
                    void sendPasswordResetEmail(firebaseAuth, invite)
                      .then(() => {
                        say('Setup requested for ' + invite);
                        send('');
                      })
                      .catch(() => { say(
                          'Account saved. Could not request email. Try again.',
                        ); },
                      );
                }}
              >
                Send setup to {invite}
              </button>
            )}
          </div>
        )}
        <form
          key={tab}
          onSubmit={(e) => {
            e.preventDefault();
            void submit(e.currentTarget);
          }}
        >
          <fieldset disabled={busy}>
            <h3>{tab === 'roster' ? 'Assign a tutor' : tabs[tab]}</h3>
            {needsPlayer && (
              <>
                {options.length === 0 ? (
                  <p>
                    {coach
                      ? 'No students assigned yet. Ask the academy to assign a student.'
                      : tab === 'session'
                        ? 'Assign a tutor in Students & tutors first.'
                        : 'A parent must add an active child profile and grant consent first. Student logins require an unlinked profile.'}
                  </p>
                ) : (
                  <label>
                    Student {coach ? '' : 'and parent'}
                    <select
                      required
                      value={id}
                      onChange={(e) => {
                        pick(e.target.value);
                        say('');
                      }}
                    >
                      <option value="">Choose student</option>
                      {options.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} · Grade {p.grade} {parent(p)} ·{' '}
                          {p.id.slice(-4)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            )}
            {tab === 'roster' && selected && (
              <label>
                Tutor for grade {selected.grade}
                <select
                  key={id}
                  name="tutor"
                  defaultValue={tutor(selected)?.id || ''}
                  required={!tutor(selected)}
                >
                  <option value="">
                    {tutor(selected) ? 'Remove assignment' : 'Select tutor'}
                  </option>
                  {r.tutors
                    .filter((t) => t.grades?.includes(selected.grade ?? 0))
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
            {tab === 'session' && options.length > 0 && (
              <>
                <p>
                  {selected && tutor(selected)?.name} Each date needs parent
                  approval. Weekly times repeat at the same UTC hour.
                </p>
                <div className="gbfields">
                  <label>
                    First class ·{' '}
                    {Intl.DateTimeFormat().resolvedOptions().timeZone}
                    <input required name="start" type="datetime-local" />
                  </label>
                  <label>
                    Minutes (1 for testing)
                    <input
                      name="minutes"
                      type="number"
                      min="1"
                      max="180"
                      required
                      defaultValue="60"
                    />
                  </label>
                  <label>
                    Repeat
                    <select name="weeks">
                      {Array.from({ length: 8 }, (_, i) => (
                        <option key={i} value={i + 1}>
                          {i ? 'Weekly × ' + String(i + 1) : 'Once'}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </>
            )}
            {(tab === 'student' || tab === 'parent' || tab === 'tutor') && (
              <div className="gbfields">
                {tab !== 'student' && (
                  <label>
                    Full name
                    <input required minLength={2} name="name" />
                  </label>
                )}
                <label>
                  {tab === 'student' ? 'Separate student login email' : 'Email'}
                  <input required type="email" name="email" />
                </label>
              </div>
            )}
            {tab === 'parent' && (
              <label>
                <input type="checkbox" name="consent" value="yes" required />{' '}
                Parent has given consent
              </label>
            )}
            {tab === 'tutor' && (
              <>
                <div className="gbfields">
                  <label>
                    Subject
                    <input required name="subject" />
                  </label>
                  <label>
                    Online tutoring URL
                    <input
                      type="url"
                      required
                      pattern="https://.+"
                      name="link"
                    />
                  </label>
                  <label>
                    Weekly availability
                    <select name="day">
                      <option value="">No regular slot</option>
                      {'MON TUE WED THU FRI SAT SUN'.split(' ').map((d) => (
                        <option key={d}>{d}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Start time (local, 1 hour)
                    <input type="time" max="22:59" name="time" />
                  </label>
                </div>
                <div>
                  Supported grades{' '}
                  {Array.from({ length: 7 }, (_, i) => (
                    <label key={i}>
                      <input
                        type="checkbox"
                        name="grades"
                        value={i + 6}
                        defaultChecked
                      />{' '}
                      {i + 6}{' '}
                    </label>
                  ))}
                </div>
              </>
            )}
            <button
              disabled={
                needsPlayer && (!selected || !options.includes(selected))
              }
            >
              {busy
                ? 'Saving…'
                : tab === 'roster'
                  ? 'Save assignment'
                  : tab === 'session'
                    ? 'Request parent approval'
                    : 'Create account'}
            </button>
          </fieldset>
        </form>
        {tab === 'roster' && (
          <>
            <input
              aria-label="Find family"
              placeholder="Search by student, parent or tutor"
              value={filter}
              onChange={(e) => { search(e.target.value); }}
            />
            {r.players
              .filter((p) =>
                [p.name, parent(p), tutor(p)?.name]
                  .join(' ')
                  .toLowerCase()
                  .includes(filter.toLowerCase()),
              )
              .map((p) => (
                <article key={p.id}>
                  <div>
                    <strong>
                      {p.name} · Grade {p.grade}
                    </strong>
                    <p>{parent(p)}</p>
                  </div>
                  <div>
                    {tutor(p)?.name || 'No tutor assigned'}
                    <p>
                      {!p.eligible
                        ? 'Check consent or activation'
                        : r.linked.includes(p.id)
                          ? 'Student login active'
                          : 'No student login'}
                    </p>
                  </div>
                  <div>
                    {p.eligible && (
                      <button
                        disabled={busy}
                        onClick={() => {
                          go('roster', p.id);
                          document.querySelector('.gbdesk')?.scrollIntoView();
                        }}
                      >
                        Edit
                      </button>
                    )}
                  </div>
                </article>
              ))}
            {(['parents', 'tutors'] as const).map((k) => (
              <details key={k}>
                <summary>
                  {k} ({r[k].length})
                </summary>
                {r[k].map((x) => (
                  <p key={x.id}>{x.name}</p>
                ))}
              </details>
            ))}
          </>
        )}
        {tab === 'session' &&
          !coach &&
          r.sessions.map((s, i) => (
            <article key={i}>
              <strong>{r.players.find((p) => p.id === s.player)?.name}</strong>
              <span>{new Date(s.start).toLocaleString()}</span>
              {s.status.replaceAll('_', ' ')}
            </article>
          ))}
      </div>
    </section>
  );
}
