import {Accounts} from '../components/Accounts';
import { AcademyHero } from '../components/ui/AcademyHero';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../components/ui/Button';
import { SelectField } from '../components/ui/FormField';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../components/ui/StateBlocks';
import { StatusBadge } from '../components/ui/StatusBadge';
import { firebaseAuthEnabled } from '../lib/firebase';
import {
  fetchTutorDashboard,
  fetchMyTutorDashboard,
  fetchTutors,
} from '../lib/apiClient';
import type {
  TutorAssignmentDto,
  TutorDashboardDto,
  TutorSummaryDto,
} from '../types/api';
import { useLiveRefresh } from '../lib/useLiveRefresh';

export function TutorDashboardPage() {
  const [tutors, setTutors] = useState<TutorSummaryDto[]>([]);
  const [selectedTutorId, setSelectedTutorId] = useState<string>('');
  const [dashboard, setDashboard] = useState<TutorDashboardDto | null>(null);
  const [selectedAssignment, setSelectedAssignment] = useState<TutorAssignmentDto | null>(null);
  const selectedAssignmentId = useRef<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTutorData = useCallback(
    async (tutorIdOverride?: string, silent = false) => {
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        if (firebaseAuthEnabled) {
          const data = await fetchMyTutorDashboard();
          setTutors([data.tutor]);
          setSelectedTutorId(data.tutor.tutor_id);
          setDashboard(data);
          const selected = data.assignments.find((a) => a.booking_id === selectedAssignmentId.current) ?? data.assignments[0] ?? null;
          selectedAssignmentId.current = selected?.booking_id ?? null;
          setSelectedAssignment(selected);
          if (silent) setError(null);
          return;
        }
        const activeTutors = await fetchTutors();
        setTutors(activeTutors);

        const targetId = tutorIdOverride ?? (selectedTutorId || activeTutors[0]?.tutor_id || '');
        if (!targetId) {
          setSelectedTutorId('');
          setDashboard(null);
          setSelectedAssignment(null);
          return;
        }

        setSelectedTutorId(targetId);
        const data = await fetchTutorDashboard(targetId);
        setDashboard(data);
        const selected = data.assignments.find((a) => a.booking_id === selectedAssignmentId.current) ?? data.assignments[0] ?? null;
        selectedAssignmentId.current = selected?.booking_id ?? null;
        setSelectedAssignment(selected);
        if (silent) setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load tutor dashboard');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [selectedTutorId],
  );

  useEffect(() => {
    void loadTutorData();
  }, [loadTutorData]);
  useLiveRefresh(() => loadTutorData(undefined, true));

  const uniqueStudentCount = dashboard
    ? new Set(dashboard.assignments.map((a) => a.player_id)).size
    : 0;
  const nextAssignment = dashboard?.assignments.filter(a=>a.booking_status!=='COMPLETED'&&Date.parse(a.start_at)>Date.now()).sort((a,b)=>Date.parse(a.start_at)-Date.parse(b.start_at))[0];

  const activeBriefAssignment = selectedAssignment ?? dashboard?.assignments[0] ?? null;
  const activeBriefReport = activeBriefAssignment
    ? dashboard?.authorized_reports.find(
        (r) => r.player_id === activeBriefAssignment.player_id,
      ) ?? null
    : null;

  return (
    <div className="flex flex-col gap-6">
      {firebaseAuthEnabled && <Accounts coach/>}{/* Top Toolbar: Tutor Account Switcher */}
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-xl border border-outline-variant bg-surface-container-low p-4">
        <div className="flex flex-wrap items-end gap-3">
          {!firebaseAuthEnabled && tutors.length > 0 && (
            <div className="min-w-64">
              <SelectField
                label="Tutor Dugout Account"
                name="selectedTutorId"
                value={selectedTutorId}
                onChange={(e) => {
                  void loadTutorData(e.target.value);
                }}
                options={tutors.map((t) => ({
                  value: t.tutor_id,
                  label: `${t.tutor_display_name} (${t.tutor_id})`,
                }))}
              />
            </div>
          )}
          <Button
            variant="secondary"
            onClick={() => {
              void loadTutorData(selectedTutorId);
            }}
          >
            Refresh schedule
          </Button>
        </div>

        <StatusBadge tone="pitch" label="Assigned students only" />
      </div>

      {loading && <LoadingState message="Loading classes…" />}

      {error && (
        <ErrorState
          title="Unable to load tutor workspace"
          message={error}
          onRetry={() => {
            void loadTutorData(selectedTutorId);
          }}
        />
      )}

      {!loading && !error && !dashboard && (
        <EmptyState
          title="No active tutors loaded"
          description="Ask the academy to connect your tutor account."
        />
      )}

      {!loading && !error && dashboard && (
        <>
          <AcademyHero label="Tutor workspace" title={dashboard.tutor.tutor_display_name} href="#classes" action="View classes">
            {nextAssignment?'Next lesson · '+nextAssignment.player_first_name+' · '+new Date(nextAssignment.start_at).toLocaleString():'No upcoming lessons. Approved sessions will appear here.'}
          </AcademyHero>
          <div className="scoreline">
            <a href="#students"><b>{uniqueStudentCount}</b>Students</a>
            <a href="#classes"><b>{dashboard.assignments.length}</b>Sessions</a>
            <a href="#students"><b>{dashboard.authorized_reports.length}</b>Reports</a>
          </div>
          {/* Assigned Bookings Table (8 cols) + Authorized Player Brief (4 cols) */}
          <section className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
            <div className="flex flex-col gap-3 lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="classes" className="font-headline text-[22px] font-semibold text-on-surface">
                  Teaching schedule
                </h2>
                <span className="font-label text-xs font-semibold text-on-surface-variant">
                  Select a class to see student progress
                </span>
              </div>

              {dashboard.assignments.length === 0 ? (
                <EmptyState
                  title="No confirmed or completed classes assigned"
                  description="Assigned classes appear here only after a parent approves a class request."
                />
              ) : (
                <div className="gb-table-wrapper">
                  <table className="gb-table">
                    <caption className="sr-only">Assigned tutoring classes</caption>
                    <thead>
                      <tr>
                        <th scope="col">Player</th>
                        <th scope="col">Subject</th>
                        <th scope="col">Local time</th>
                        <th scope="col">Contact</th>
                        <th scope="col">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dashboard.assignments.map((row) => {
                        const isSelected = activeBriefAssignment?.booking_id === row.booking_id;
                        return (
                          <tr
                            key={row.booking_id}
                            tabIndex={0}
                            onClick={() => {
                              selectedAssignmentId.current = row.booking_id;
                              setSelectedAssignment(row);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                selectedAssignmentId.current = row.booking_id;
                                setSelectedAssignment(row);
                              }
                            }}
                            className={`cursor-pointer transition-colors ${
                              isSelected
                                ? 'bg-surface-container-high'
                                : 'hover:bg-surface-container'
                            }`}
                          >
                            <th scope="row">
                              <div
                                className={
                                  isSelected ? 'text-primary' : 'text-on-surface'
                                }
                              >
                                {row.player_first_name}
                                {row.player_grade ? ` (Grade ${String(row.player_grade)})` : ''}
                              </div>
                              <div className="font-mono text-[11px] font-normal text-on-surface-variant">
                                {row.booking_id}
                              </div>
                            </th>
                            <td data-label="Subject">{row.subject}</td>
                            <td data-label="Schedule" className="font-mono text-xs text-primary">
                              {new Date(row.start_at).toLocaleString()}
                            </td>
                            <td data-label="Contact" className="text-xs text-on-surface-variant">
                              Via parent
                            </td>
                            <td data-label="Status">
                              <StatusBadge
                                tone={
                                  row.booking_status === 'CONFIRMED' ||
                                  row.booking_status === 'RESCHEDULED'
                                    ? 'pitch'
                                    : 'neutral'
                                }
                                label={row.booking_status}
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Interactive Authorized Player Brief (4 cols) */}
            <article className="flex h-full flex-col justify-between gap-4 rounded-xl border border-outline-variant bg-surface-container-low p-6 lg:col-span-4">
              <div className="flex flex-col gap-4">
                <header>
                  <span className="font-label text-[11px] font-medium text-primary">
                    STUDENT PROGRESS
                  </span>
                  <h2 id="students" className="mt-0.5 font-title text-lg font-semibold text-on-surface">
                    {activeBriefAssignment
                      ? `${activeBriefAssignment.player_first_name} (${activeBriefAssignment.player_id})`
                      : 'No student selected'}
                  </h2>
                  <p className="text-xs text-on-surface-variant">
                    {activeBriefReport
                      ? `From Progress Report ${activeBriefReport.report_id}`
                      : 'No authorized progress report yet'}
                  </p>
                </header>

                {activeBriefReport ? (
                  <>
                    <div className="flex flex-col gap-1 rounded-lg border border-secondary bg-secondary-container p-4">
                      <div className="font-label text-[11px] font-medium text-primary">
                        Next Matchday Study Focus
                      </div>
                      <p className="text-sm text-on-secondary-container">
                        {activeBriefReport.next_steps.join(' • ')}
                      </p>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-on-surface-variant">Evidence Window</span>
                        <span className="font-mono text-secondary">
                          {activeBriefReport.evidence_window}
                        </span>
                      </div>
                      <div className="text-on-surface-variant">
                        <strong className="text-on-surface">Strengths:</strong>{' '}
                        {activeBriefReport.strengths.join('; ')}
                      </div>
                    </div>
                  </>
                ) : (
                  <EmptyState
                    title="No report yet"
                    description="Once a parent submits post-class feedback for this student, the authorized summary appears here."
                  />
                )}
              </div>

              <div className="flex items-center justify-between border-t border-outline-variant pt-3 text-xs">
                <span className="text-on-surface-variant">Parent copied on all summaries</span>
                <span className="material-symbols-outlined text-[18px] text-secondary" aria-hidden="true">
                  verified
                </span>
              </div>
            </article>
          </section>
        </>
      )}
    </div>
  );
}