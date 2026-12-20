import type {
  BookingDto,
  FootballPlanDto,
  MatchOfferDto,
  PlayerRecordDto,
} from '../types/api';
import './balance.css';
export function BalanceWeek({
  player,
  bookings,
  plans,
  offers = [],
}: {
  player: PlayerRecordDto;
  bookings: BookingDto[];
  plans: FootballPlanDto[];
  offers?: MatchOfferDto[];
}) {
  const timeZone = player.training_slots[0]?.timezone ?? 'UTC';
  const date = new Intl.DateTimeFormat('sv-SE', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
  });
  const today = date.format(new Date());
  const first = new Date(today + 'T00:00:00Z');
  first.setUTCDate(first.getUTCDate() - ((first.getUTCDay() + 6) % 7));
  const plan = plans.find(
    (p) => p.week_start.slice(0, 10) === first.toISOString().slice(0, 10),
  );
  const times = (start: string, end: string) =>
    clock.format(new Date(start)) + ' – ' + clock.format(new Date(end));
  return (
    <section className="balanceBox">
      <h2>School &amp; football</h2>
      <p>
        Study focus · {player.weak_subjects.join(', ')} · {timeZone}
      </p>
      <div className="balanceDays">
        {['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map((day, i) => {
          const d = new Date(first.getTime() + 86400000 * i);
          const key = d.toISOString().slice(0, 10);
          const pitch = player.training_slots.filter((s) => s.day === day);
          const drills = plan?.drills.filter((s) => s.day === day) ?? [];
          const study = bookings.filter(
            (b) =>
              ['CONFIRMED', 'RESCHEDULED', 'COMPLETED'].includes(
                b.booking_status,
              ) && date.format(new Date(b.start_at)) === key,
          );
          const pending = offers.filter(
            (o) =>
              o.approval_status === 'PENDING_PARENT_APPROVAL' &&
              Date.parse(o.expires_at) > Date.now() &&
              date.format(new Date(o.proposed_start)) === key,
          );
          return (
            <article
              key={day}
              aria-current={today === key ? 'date' : undefined}
            >
              <strong>
                {day} {d.getUTCDate()}
              </strong>
              {study.map((b) => (
                <div key={b.booking_id}>
                  Tutoring
                  <br />
                  {times(b.start_at, b.end_at)}
                  <br />
                  {b.tutor_display_name}
                </div>
              ))}
              {pending.map((o) => (
                <div className="pending" key={o.offer_id}>
                  {o.subject} · awaiting approval
                  <br />
                  {times(o.proposed_start, o.proposed_end)}
                </div>
              ))}
              {pitch.map((s, j) => (
                <div key={j} className="pitchTime">
                  Football
                  <br />
                  {s.start_time} – {s.end_time}
                </div>
              ))}
              {drills.map((s, j) => (
                <div key={j} className="pitchTime">
                  {s.session} · {s.duration_minutes} min
                </div>
              ))}
              {!pitch.length &&
                !drills.length &&
                !study.length &&
                !pending.length && <small>Open day</small>}
            </article>
          );
        })}
      </div>
      <h3>Nutrition &amp; recovery</h3>
      {plan ? (
        <>
          <ul>
            {plan.wellbeing_tips.map((tip, i) => (
              <li key={i}>{tip}</li>
            ))}
          </ul>
          <p>{plan.rest_notes}</p>
        </>
      ) : (
        <p>
          This week’s food, hydration and rest tips will appear with the
          football plan.
        </p>
      )}
    </section>
  );
}
