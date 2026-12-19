/**
 * Coach Assessment Dashboard
 *
 * Shows:
 *  - Pilot class info and submission tracking (5 players)
 *  - Per-player summary cards (attendance, effort, technical average, fitness)
 *  - Full submission log table
 *  - Google Sheet and Apps Script status badges
 *  - Reset button (dev / re-test)
 */

import { useCallback, useEffect, useState } from 'react';
import { Card } from '../components/ui/Card';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateBlocks';
import { StatusBadge } from '../components/ui/StatusBadge';
import {
  fetchCoachSubmissions,
  fetchCoachSummary,
} from '../lib/apiClient';
import type { CoachPlayerSummaryDto, CoachSubmissionDto } from '../types/api';
import { useLiveRefresh } from '../lib/useLiveRefresh';

const PILOT_CLASS = {
  id: import.meta.env.VITE_PILOT_CLASS_INSTANCE_ID || 'Assessment pilot',
  classId: import.meta.env.VITE_PILOT_CLASS_ID || 'Set in academy schedule',
  date: import.meta.env.VITE_PILOT_CLASS_DATE || 'Set in academy schedule',
  time: import.meta.env.VITE_PILOT_CLASS_TIME || 'Set in academy schedule',
  coach: import.meta.env.VITE_PILOT_COACH_NAME || 'Assigned coach',
  team: import.meta.env.VITE_PILOT_TEAM_NAME || 'Academy team',
  playerCount: Number(import.meta.env.VITE_PILOT_PLAYER_COUNT || 5),
};

const APPS_SCRIPT_DEPLOY_URL = import.meta.env.VITE_APPS_SCRIPT_URL?.trim();
const GOOGLE_SHEET_ID = import.meta.env.VITE_GOOGLE_SHEET_ID?.trim();
const SHEET_URL = GOOGLE_SHEET_ID
  ? `https://docs.google.com/spreadsheets/d/${encodeURIComponent(GOOGLE_SHEET_ID)}/edit`
  : undefined;

function attendanceTone(status: string): 'pitch' | 'gold' | 'danger' | 'neutral' {
  switch (status) {
    case 'Present': return 'pitch';
    case 'Late': return 'gold';
    case 'Absent': return 'danger';
    default: return 'neutral';
  }
}

function effortBar(effort: string | null | undefined) {
  const val = effort ? Number(effort) : 0;
  if (!val) return null;
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-24 overflow-hidden rounded-full bg-surface-container-high">
        <div
          className="h-full rounded-full bg-primary transition-all"
          style={{ width: `${String((val / 5) * 100)}%` }}
        />
      </div>
      <span className="font-mono text-xs text-on-surface-variant">{val}/5</span>
    </div>
  );
}

export function CoachAssessmentPage() {
  const [summary, setSummary] = useState<CoachPlayerSummaryDto[]>([]);
  const [submissions, setSubmissions] = useState<CoachSubmissionDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const [sumData, subData] = await Promise.all([
        fetchCoachSummary(),
        fetchCoachSubmissions(),
      ]);
      setSummary(sumData);
      setSubmissions(subData);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load coach assessment data.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useLiveRefresh(() => load(true));

  const submitted = summary.length;
  const pending = PILOT_CLASS.playerCount - submitted;
  const presentCount = submissions.filter((s) => s.attendance_status === 'Present').length;

  return (
    <div className="flex flex-col gap-6">

      {/* Header toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-outline-variant bg-surface-container-low p-4">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone="pitch" label={`Class: ${PILOT_CLASS.id}`} />
          <StatusBadge tone="gold" label={`${PILOT_CLASS.date} · ${PILOT_CLASS.time}`} />
          <StatusBadge tone="neutral" label={`Coach: ${PILOT_CLASS.coach}`} />
          <StatusBadge
            tone={submitted === PILOT_CLASS.playerCount ? 'pitch' : 'gold'}
            label={`${String(submitted)}/${String(PILOT_CLASS.playerCount)} submitted`}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {SHEET_URL && (
            <a
              href={SHEET_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-outline-variant bg-surface-container px-3 py-2 font-label text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container-high"
            >
              <span className="material-symbols-outlined text-[16px]">table_chart</span>
              Open academy sheet
            </a>
          )}
          {APPS_SCRIPT_DEPLOY_URL && (
            <a
              href={APPS_SCRIPT_DEPLOY_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-outline-variant bg-surface-container px-3 py-2 font-label text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container-high"
            >
              <span className="material-symbols-outlined text-[16px]">code</span>
              Apps Script deployment
            </a>
          )}
          <button
            type="button"
            onClick={() => { void load(); }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 font-label text-xs font-semibold text-on-primary transition-colors hover:bg-primary/90"
          >
            <span className="material-symbols-outlined text-[16px]">refresh</span>
            Refresh
          </button>
        </div>
      </div>

      {/* KPI strip */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: 'Forms Submitted', value: submitted, icon: 'task_alt', tone: 'text-primary' },
          { label: 'Pending', value: pending, icon: 'pending', tone: pending > 0 ? 'text-gold' : 'text-secondary' },
          { label: 'Present Today', value: presentCount, icon: 'sports_soccer', tone: 'text-secondary' },
          { label: 'Absent / Late', value: submissions.filter(s => s.attendance_status !== 'Present').length, icon: 'person_off', tone: 'text-error' },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="flex items-center justify-between gap-2 rounded-xl border border-outline-variant bg-surface-container-low p-4"
          >
            <div className="flex flex-col gap-1">
              <span className="font-label text-xs font-semibold text-on-surface-variant">{kpi.label}</span>
              <span className={`font-headline text-[28px] font-bold leading-9 tabular-nums ${kpi.tone}`}>
                {String(kpi.value)}
              </span>
            </div>
            <span className={`material-symbols-outlined text-[24px] ${kpi.tone}`} aria-hidden="true">
              {kpi.icon}
            </span>
          </div>
        ))}
      </section>

      {loading && <LoadingState message="Loading assessment submissions…" />}
      {error && (
        <ErrorState
          title="Cannot load assessments"
          message={`${error} Make sure the backend API is running.`}
          onRetry={() => { void load(); }}
        />
      )}

      {!loading && !error && (
        <>
          {/* Per-player summary cards */}
          <section className="flex flex-col gap-3">
            <h2 className="font-headline text-[22px] font-semibold text-on-surface">
              Player Assessments
            </h2>
            {summary.length === 0 ? (
              <EmptyState
                title="No submissions yet"
                description="Run setupPilot() and runPilotNow() in Apps Script, then submit each player's form link. Results appear here instantly."
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {summary.map((p) => (
                  <div
                    key={p.player_id}
                    className="flex flex-col gap-3 rounded-xl border border-outline-variant bg-surface-container-low p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-title text-base font-semibold text-on-surface">
                        {p.player_name}
                      </span>
                      <StatusBadge tone={attendanceTone(p.latest_attendance)} label={p.latest_attendance} />
                    </div>
                    <div className="flex flex-col gap-1.5 text-xs text-on-surface-variant">
                      <div className="flex items-center justify-between">
                        <span>Effort</span>
                        {effortBar(p.latest_effort) ?? <span className="text-on-surface-variant">—</span>}
                      </div>
                      <div className="flex items-center justify-between">
                        <span>Technical avg</span>
                        <span className="font-mono font-semibold text-primary">
                          {p.avg_technical !== null ? `${String(p.avg_technical)}/5` : '—'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>Fitness result</span>
                        <span className="font-mono text-on-surface">{p.latest_fitness ?? '—'}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>Submissions</span>
                        <span className="font-mono text-on-surface">{String(p.submissions)}</span>
                      </div>
                    </div>
                    <div className="text-[11px] text-on-surface-variant">
                      Last: {new Date(p.latest_submission).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Full submission log */}
          <Card title="Submission Log" subtitle="All form responses received from Apps Script">
            {submissions.length === 0 ? (
              <EmptyState
                title="No submissions yet"
                description="Submit a prefilled form link to see data here."
              />
            ) : (
              <div className="gb-table-wrapper">
                <table className="gb-table">
                  <caption className="sr-only">Coach assessment submission log</caption>
                  <thead>
                    <tr>
                      <th scope="col">Player</th>
                      <th scope="col">Attendance</th>
                      <th scope="col">Effort</th>
                      <th scope="col">Tech Avg</th>
                      <th scope="col">Fitness</th>
                      <th scope="col">Received</th>
                    </tr>
                  </thead>
                  <tbody>
                    {submissions.map((s) => (
                      <tr key={s.id} className="hover:bg-surface-container">
                        <th scope="row">{s.player_name}</th>
                        <td data-label="Attendance">
                          <StatusBadge tone={attendanceTone(s.attendance_status)} label={s.attendance_status} />
                        </td>
                        <td data-label="Effort" className="font-mono text-xs">
                          {s.effort ? `${s.effort}/5` : '—'}
                        </td>
                        <td data-label="Tech Avg" className="font-mono text-xs text-primary">
                          {s.technical_average !== null ? `${String(s.technical_average)}/5` : '—'}
                        </td>
                        <td data-label="Fitness" className="text-xs">
                          {s.fitness_result
                            ? `${s.fitness_test_name ?? ''}: ${s.fitness_result}`
                            : s.fitness_test_due === 'No'
                              ? 'Not scheduled'
                              : '—'}
                        </td>
                        <td data-label="Received" className="font-mono text-xs text-on-surface-variant">
                          {new Date(s.received_at).toLocaleTimeString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Integration status */}
          <Card title="Integration Status" subtitle="Apps Script → Backend → Google Sheet connection">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="flex flex-col gap-2 rounded-lg border border-outline-variant p-4">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[20px] text-primary">code</span>
                  <span className="font-title text-sm font-semibold">Apps Script</span>
                </div>
                <p className="text-xs text-on-surface-variant">
                  <code>runPilotNow()</code> sends the coach email.<br />
                  <code>onAssessmentSubmit()</code> POSTs each form response to this backend.
                </p>
                {APPS_SCRIPT_DEPLOY_URL ? (
                  <a href={APPS_SCRIPT_DEPLOY_URL} target="_blank" rel="noopener noreferrer"
                    className="text-xs font-semibold text-primary hover:underline">
                    Open academy Apps Script →
                  </a>
                ) : (
                  <span className="text-xs text-on-surface-variant">Deployment URL not configured</span>
                )}
              </div>
              <div className="flex flex-col gap-2 rounded-lg border border-outline-variant p-4">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[20px] text-secondary">dns</span>
                  <span className="font-title text-sm font-semibold">Backend API</span>
                </div>
                <p className="text-xs text-on-surface-variant">
                  <code>POST /api/coach-assessment/submission</code><br />
                  Authenticated submissions are deduplicated and stored in the configured data adapter. Configure the HTTPS endpoint and shared secret in Apps Script.
                </p>
                <StatusBadge tone={submissions.length > 0 ? 'pitch' : 'neutral'}
                  label={submissions.length > 0 ? 'Receiving data' : 'Waiting for first submission'} />
              </div>
              <div className="flex flex-col gap-2 rounded-lg border border-outline-variant p-4">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[20px] text-gold">table_chart</span>
                  <span className="font-title text-sm font-semibold">Google Sheet</span>
                </div>
                <p className="text-xs text-on-surface-variant">
                  Form responses are saved into the master workbook tabs. Backend mirrors are durable with the Sheets adapter or local mock snapshot.
                </p>
                {SHEET_URL ? (
                  <a href={SHEET_URL} target="_blank" rel="noopener noreferrer"
                    className="text-xs font-semibold text-primary hover:underline">
                    Open academy workbook →
                  </a>
                ) : (
                  <span className="text-xs text-on-surface-variant">Workbook URL not configured</span>
                )}
              </div>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
