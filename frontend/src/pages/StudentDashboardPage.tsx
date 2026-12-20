import {BalanceWeek} from '../components/BalanceWeek';
import { AcademyHero } from '../components/ui/AcademyHero';
import { useCallback, useEffect, useState } from 'react';
import { Card } from '../components/ui/Card';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateBlocks';
import { fetchBookings, fetchFootballPlans, fetchPlayers, fetchProgressReports } from '../lib/apiClient';
import type { BookingDto, FootballPlanDto, PlayerRecordDto, ProgressReportDto } from '../types/api';
import { useLiveRefresh } from '../lib/useLiveRefresh';

export function StudentDashboardPage() {
  const [player, setPlayer] = useState<PlayerRecordDto | null>(null);
  const [bookings, setBookings] = useState<BookingDto[]>([]);
  const [reports, setReports] = useState<ProgressReportDto[]>([]);
  const [plans, setPlans] = useState<FootballPlanDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async (silent = false) => {
    try {
      const players = await fetchPlayers();
      const ownPlayer = players[0];
      if (!ownPlayer) throw new Error('Your player profile is not linked yet. Ask your parent or academy administrator for help.');
      const [classList, reportList, planList] = await Promise.all([
        fetchBookings(ownPlayer.player_id),
        fetchProgressReports(ownPlayer.player_id),
        fetchFootballPlans(ownPlayer.player_id),
      ]);
      setPlayer(ownPlayer);
      setBookings(classList.filter((booking) => ['CONFIRMED', 'RESCHEDULED', 'COMPLETED'].includes(booking.booking_status)));
      setReports(reportList);
      setPlans(planList);
      if (silent) setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load your player dashboard.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => { void loadDashboard(); }, [loadDashboard]);
  useLiveRefresh(() => loadDashboard(true));

  if (loading) return <LoadingState message="Loading your approved classes and progress…" />;
  if (error) return <ErrorState title="Player dashboard unavailable" message={error} />;
  if (!player) return <EmptyState title="Player profile not linked" description="Ask your parent or academy administrator to link your account." />;

  const next=bookings.filter(b=>b.booking_status!=='COMPLETED'&&Date.parse(b.end_at)>Date.now()).sort((a,b)=>Date.parse(a.start_at)-Date.parse(b.start_at))[0];
  return (
    <div className="space-y-6">
      <AcademyHero label={'Student · Grade '+String(player.grade)} title={'Hi, '+player.first_name} href={next?'#classes':'#football'} action={next?'View schedule':'See football plan'}>
        {next?'Next class · '+new Date(next.start_at).toLocaleString():'You’re all caught up on classes. Check your latest training plan.'}
      </AcademyHero>
      <div className="scoreline">
        <a href="#classes"><b>{bookings.filter(b=>b.booking_status==='COMPLETED').length}</b>Classes done</a>
        <a href="#football"><b>{plans[0]?.drills.length??0}</b>Drills</a>
        <a href="#progress"><b>{reports.length}</b>Reports</a>
      </div>
      <BalanceWeek player={player} bookings={bookings} plans={plans}/>
      <section className="grid gap-5 lg:grid-cols-2">
        <Card>
          <h3 className="text-xl font-semibold" id="classes">My classes</h3>
          {bookings.length ? <ul className="mt-4 space-y-3">{bookings.map((booking) => <li key={booking.booking_id} className="rounded-xl border border-outline-variant p-4"><strong>{booking.tutor_display_name ?? 'Tutor session'}</strong><p className="mt-1 text-sm text-on-surface-variant">{new Date(booking.start_at).toLocaleString()} · {booking.booking_status.toLowerCase()}</p></li>)}</ul> : <p className="mt-3 text-sm text-on-surface-variant">No parent-approved classes yet.</p>}
        </Card>
        <Card>
          <h3 className="text-xl font-semibold" id="football">Training plan</h3>
          {plans.length ? <ul className="mt-4 space-y-3">{plans.map((plan) => <li key={plan.plan_id} className="rounded-xl border border-outline-variant p-4"><strong>Week of {plan.week_start}</strong><ul className="drills">{plan.drills.map((drill,i)=><li key={i}><b>{drill.day}</b><span>{drill.session}</span><small>{drill.duration_minutes} min</small></li>)}</ul>
<p className="mt-2 text-sm">{plan.rest_notes}</p><p className="mt-2 text-xs text-on-surface-variant">General guidance only. If something hurts, tell your parent and speak with a qualified professional.</p></li>)}</ul> : <p className="mt-3 text-sm text-on-surface-variant">Your coach guidance will show here when it is ready.</p>}
        </Card>
      </section>
      <Card>
        <h3 className="text-xl font-semibold" id="progress">Learning progress</h3>
        {reports.length ? <ul className="mt-4 space-y-3">{reports.map((report) => <li key={report.report_id} className="rounded-xl border border-outline-variant p-4"><p className="text-xs text-on-surface-variant">Report · {new Date(report.generated_at).toLocaleDateString()}</p><p className="mt-2"><strong>Strengths:</strong> {report.strengths.join(', ') || 'Not recorded'}</p><p className="mt-1"><strong>Next steps:</strong> {report.next_steps.join(', ') || 'Not recorded'}</p></li>)}</ul> : <p className="mt-3 text-sm text-on-surface-variant">Progress reports will appear after your classes.</p>}
      </Card>
    </div>
  );
}
