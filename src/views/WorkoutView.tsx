import React, { useMemo, useState } from 'react';
import {
  Check,
  Dumbbell,
  Flame,
  Info,
  Mic,
  Play,
  Plus,
  Share2,
  Sparkles,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { useApp, type FinishWorkoutResult } from '../context/AppContext';
import { STARTER_SPLITS } from '../data/exercises';
import { getExerciseTechniqueTip } from '../lib/aiCoach';
import { formatKg } from '../lib/progressionEngine';
import { formatWorkoutShareText } from '../lib/shareCodec';
import { ExercisePickerModal } from '../components/ExercisePickerModal';
import type {
  LoggedExercise,
  LoggedSet,
  NextPlanExercise,
  ProgressionAction,
  SetType,
} from '../types/workout';

export interface WorkoutViewProps {
  onOpenVoice: (target?: LoggedExercise | null) => void;
  onOpenShare: (routineId?: string) => void;
}

const TEMPO_OPTIONS = ['3-1-1-0', '2-1-1-1', '3-0-1-1', '2-0-1-1', '4-0-1-1', '1-0-1-0'];

function formatElapsed(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) return `${hrs}:${pad(mins)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
}

function getSetBadgeLabel(setType: SetType, workingIndex: number): string {
  if (setType === 'warmup') return 'R';
  if (setType === 'drop') return 'D';
  return String(workingIndex);
}

function getDeltaPillClass(action: ProgressionAction): string {
  if (action === 'increase_weight' || action === 'increase_reps') {
    return 'delta-up-pill';
  }
  if (action === 'tempo_fix' || action === 'deload') {
    return 'delta-warn-pill';
  }
  return 'badge badge-neutral';
}

function formatShortTarget(weightKg: number, reps: number): string {
  if (weightKg > 0) {
    return `${formatKg(weightKg).replace(' kg', '')}×${reps}`;
  }
  return `${reps}×`;
}

function formatFullTarget(sets: number, reps: number, weightKg: number): string {
  if (weightKg > 0) {
    return `${sets}×${reps} · ${formatKg(weightKg)}`;
  }
  return `${sets}×${reps}`;
}

function formatPreviousCompact(prevSets: LoggedSet[], hint?: NextPlanExercise): {
  main: string;
  sub: string;
} {
  const working = prevSets.filter((s) => s.setType !== 'warmup');
  const source = working.length > 0 ? working : prevSets;
  if (source.length > 0) {
    const repSet = source[0];
    const main =
      repSet.weightKg > 0
        ? `${formatKg(repSet.weightKg)} × ${repSet.reps}`
        : `${repSet.reps} powt.`;
    return {
      main,
      sub: `Zapas ${repSet.rir} · ${source.length} ser.`,
    };
  }
  if (hint?.previousSummary) {
    const parts = hint.previousSummary.split('@');
    return {
      main: parts[0]?.trim() || hint.previousSummary,
      sub: parts[1]?.trim() || '',
    };
  }
  return {
    main: 'Pierwszy raz',
    sub: 'Brak zapisu',
  };
}

function formatPctBadge(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  const formatted = rounded.toFixed(1).replace('.', ',').replace(',0', '');
  return rounded > 0 ? `+${formatted}%` : `${formatted}%`;
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export const WorkoutView: React.FC<WorkoutViewProps> = ({
  onOpenVoice,
}) => {
  const {
    routines,
    nextPlan,
    aiReport,
    activeWorkout,
    elapsedSeconds,
    installStarterSplit,
    startWorkoutFromRoutine,
    startEmptyWorkout,
    cancelActiveWorkout,
    addExerciseToActiveWorkout,
    removeExerciseFromActiveWorkout,
    updateActiveExerciseTempo,
    addSetToActiveExercise,
    removeSetFromActiveExercise,
    updateActiveSet,
    cycleSetType,
    finishWorkout,
    getPreviousSetsForExercise,
    getPlanForRoutine,
    setActiveTab,
    showToast,
  } = useApp();

  const [pickerOpen, setPickerOpen] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [summaryResult, setSummaryResult] = useState<FinishWorkoutResult | null>(null);
  const [infoExercise, setInfoExercise] = useState<LoggedExercise | null>(null);
  const [selectedDayId, setSelectedDayId] = useState<string | null>(null);

  const sortedRoutines = useMemo(
    () => [...routines].sort((a, b) => a.orderIndex - b.orderIndex),
    [routines],
  );

  // Day previewed on idle home screen
  const displayedRoutine = useMemo(() => {
    if (selectedDayId) {
      const found = sortedRoutines.find((r) => r.id === selectedDayId);
      if (found) return found;
    }
    if (nextPlan) {
      const found = sortedRoutines.find((r) => r.id === nextPlan.routineId);
      if (found) return found;
    }
    return sortedRoutines[0] ?? null;
  }, [selectedDayId, sortedRoutines, nextPlan]);

  const isDisplayedNext =
    displayedRoutine !== null && nextPlan?.routineId === displayedRoutine.id;

  const displayedPlan = useMemo(
    () => (displayedRoutine ? getPlanForRoutine(displayedRoutine.id) : null),
    [displayedRoutine, getPlanForRoutine],
  );

  const displayedPlanMap = useMemo(() => {
    const map = new Map<string, NextPlanExercise>();
    if (displayedPlan) {
      for (const ex of displayedPlan.exercises) {
        map.set(ex.exerciseId, ex);
      }
    }
    return map;
  }, [displayedPlan]);

  const activePlan = useMemo(
    () =>
      activeWorkout?.routineId
        ? getPlanForRoutine(activeWorkout.routineId)
        : nextPlan,
    [activeWorkout?.routineId, getPlanForRoutine, nextPlan],
  );

  const activePlanMap = useMemo(() => {
    const map = new Map<string, NextPlanExercise>();
    if (activePlan) {
      for (const ex of activePlan.exercises) {
        map.set(ex.exerciseId, ex);
      }
    }
    return map;
  }, [activePlan]);

  const liveMetrics = useMemo(() => {
    if (!activeWorkout) {
      return { totalVolumeKg: 0, completedSets: 0, totalSets: 0 };
    }
    let totalVolumeKg = 0;
    let completedSets = 0;
    let totalSets = 0;
    for (const ex of activeWorkout.exercises) {
      for (const s of ex.sets) {
        totalSets += 1;
        if (s.completed) {
          completedSets += 1;
          if (s.setType !== 'warmup') {
            totalVolumeKg += Math.max(0, s.weightKg) * Math.max(0, s.reps);
          }
        }
      }
    }
    return {
      totalVolumeKg: Math.round(totalVolumeKg * 10) / 10,
      completedSets,
      totalSets,
    };
  }, [activeWorkout]);

  const handleFinish = () => {
    if (liveMetrics.completedSets === 0) {
      showToast('Zaznacz przynajmniej jedną serię (✓), aby zapisać trening.', 'info');
      return;
    }
    const result = finishWorkout();
    if (result) {
      setSelectedDayId(null);
      setSummaryResult(result);
    }
  };

  const handleShareWorkoutText = async (text: string) => {
    const ok = await copyTextSafe(text);
    showToast(
      ok ? 'Skopiowano wynik!' : 'Nie udało się skopiować wyniku.',
      ok ? 'success' : 'error',
    );
  };

  const activeRoutine = useMemo(() => {
    if (!activeWorkout) return undefined;
    return routines.find((r) => r.id === activeWorkout.routineId);
  }, [activeWorkout, routines]);

  const infoData = useMemo(() => {
    if (!infoExercise) return null;
    const hint = activePlanMap.get(infoExercise.exerciseId);
    const tips = getExerciseTechniqueTip(
      infoExercise.exerciseId,
      infoExercise.tempo,
      activeRoutine?.notes,
    );
    return { hint, ...tips };
  }, [infoExercise, activePlanMap, activeRoutine]);

  // Post-workout summary modal
  const summaryModal = summaryResult ? (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Podsumowanie treningu"
    >
      <div className="modal-sheet">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 12,
                backgroundColor: 'var(--success-soft)',
                color: 'var(--success)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Check size={22} strokeWidth={2.6} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
                Trening zapisany!
              </h2>
              <p className="muted-text" style={{ margin: 0, fontSize: 12 }}>
                {summaryResult.workout.routineName}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={() => setSummaryResult(null)}
            aria-label="Zamknij"
          >
            <X size={20} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="kpi-strip">
            <div className="kpi-tile kpi-tile-blue">
              <span className="kpi-label">Czas</span>
              <span className="kpi-val">{formatElapsed(summaryResult.workout.durationSeconds)}</span>
            </div>
            <div className="kpi-tile kpi-tile-green">
              <span className="kpi-label">Objętość</span>
              <span className="kpi-val" style={{ fontSize: '0.95rem' }}>
                {formatKg(summaryResult.workout.totalVolumeKg).replace(' kg', '')} kg
              </span>
            </div>
            <div className="kpi-tile kpi-tile-amber">
              <span className="kpi-label">Serie</span>
              <span className="kpi-val">{summaryResult.workout.totalSets}</span>
            </div>
          </div>

          {summaryResult.workout.personalRecords.length > 0 && (
            <div
              style={{
                backgroundColor: 'var(--warning-soft)',
                borderRadius: 12,
                padding: '10px 12px',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontWeight: 800,
                  fontSize: 13,
                  color: 'var(--warning-ink)',
                }}
              >
                <Trophy size={15} />
                Nowe rekordy ({summaryResult.workout.personalRecords.length})
              </div>
              {summaryResult.workout.personalRecords.slice(0, 4).map((pr, idx) => (
                <div key={`${pr.exerciseId}-${idx}`} style={{ fontSize: 12, color: 'var(--ink)' }}>
                  <strong>{pr.exerciseName}</strong> — {formatKg(pr.value)}
                </div>
              ))}
            </div>
          )}

          {/* Saved AI assessment */}
          <div className="ai-note-box" style={{ border: '1.5px solid var(--primary-soft)' }}>
            <div className="ai-note-head">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Sparkles size={15} color="var(--primary)" />
                Ocena AI zapisana
              </span>
              <span className="badge badge-blue">
                {summaryResult.snapshot.strengthChangePercent > 0
                  ? formatPctBadge(summaryResult.snapshot.strengthChangePercent)
                  : 'Baza'}
              </span>
            </div>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)' }}>
              {summaryResult.snapshot.headline}
            </div>
            <ul className="ai-bullet-list">
              {summaryResult.snapshot.insights.slice(0, 2).map((line, idx) => (
                <li key={idx}>{line}</li>
              ))}
            </ul>
          </div>

          {/* Next training red targets preview */}
          {summaryResult.nextPlan && (
            <div className="card-subtle" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--primary)', textTransform: 'uppercase' }}>
                Następny dzień: {summaryResult.nextPlan.routineName}
              </div>
              {summaryResult.nextPlan.exercises.slice(0, 5).map((ex) => (
                <div
                  key={ex.exerciseId}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    fontSize: 13,
                  }}
                >
                  <span style={{ fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {ex.name}
                  </span>
                  <span className="target-red-chip">
                    {formatFullTarget(ex.targetSets, ex.targetReps, ex.targetWeightKg)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="modal-footer" style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ flex: 1 }}
            onClick={() => handleShareWorkoutText(formatWorkoutShareText(summaryResult.workout))}
          >
            <Share2 size={16} />
            Kopiuj
          </button>
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: 1.4 }}
            onClick={() => setSummaryResult(null)}
          >
            Gotowe
          </button>
        </div>
      </div>
    </div>
  ) : null;

  // ============================
  // IDLE HOME VIEW (ULTRA-CLEAN)
  // ============================
  if (!activeWorkout) {
    const strengthDisplay =
      aiReport.totalWorkouts === 0
        ? 'Start'
        : aiReport.strengthChangePercent === 0
          ? 'Baza'
          : formatPctBadge(aiReport.strengthChangePercent);

    const strengthTileClass =
      aiReport.trend === 'fatigue'
        ? 'kpi-tile kpi-tile-red'
        : aiReport.trend === 'rising'
          ? 'kpi-tile kpi-tile-green'
          : 'kpi-tile kpi-tile-blue';

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {sortedRoutines.length === 0 ? (
          <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h1 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>Wybierz plan startowy</h1>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {STARTER_SPLITS.map((split) => (
                <div
                  key={split.id}
                  className="card-subtle"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 15 }}>{split.name}</div>
                    <div className="muted-text" style={{ fontSize: 12 }}>{split.daysPerWeek}</div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => installStarterSplit(split.id)}
                  >
                    Wgraj
                  </button>
                </div>
              ))}
            </div>
            <button type="button" className="btn btn-secondary btn-block" onClick={startEmptyWorkout}>
              <Plus size={16} />
              Pusty trening
            </button>
          </section>
        ) : (
          <>
            {/* Day Switcher Pills */}
            <div className="chip-row" style={{ paddingBottom: 2 }}>
              {sortedRoutines.map((routine, idx) => {
                const isSelected = displayedRoutine?.id === routine.id;
                const isScheduled = nextPlan?.routineId === routine.id;
                return (
                  <button
                    key={routine.id}
                    type="button"
                    className={`chip${isSelected ? ' chip-active' : ''}`}
                    style={{
                      flexShrink: 0,
                      fontWeight: 700,
                      borderWidth: isScheduled && !isSelected ? 2 : 1,
                      borderColor: isScheduled && !isSelected ? 'var(--primary)' : undefined,
                    }}
                    onClick={() => setSelectedDayId(routine.id)}
                  >
                    Trening {idx + 1}
                    {isScheduled ? ' · Dziś' : ''}
                  </button>
                );
              })}
            </div>

            {/* TODAY WORKOUT CARD — ZERO CLUTTER, RED TARGETS */}
            {displayedRoutine && (
              <section className="today-card">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span className="today-badge">
                      <Flame size={13} />
                      {isDisplayedNext ? 'Dziś do zrobienia' : 'Podgląd dnia'}
                    </span>
                    <span className="muted-text mono" style={{ fontSize: 12, fontWeight: 700 }}>
                      {displayedRoutine.exercises.length} ćw.
                    </span>
                  </div>
                  <h1 style={{ fontSize: 20, fontWeight: 800, margin: 0, lineHeight: 1.2 }}>
                    {displayedRoutine.name}
                  </h1>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {displayedRoutine.exercises.map((rx, idx) => {
                    const hint = displayedPlanMap.get(rx.exerciseId);
                    const weightKg = hint ? hint.targetWeightKg : (rx.startingWeightKg ?? 0);
                    const reps = hint ? hint.targetReps : rx.repRangeMin;
                    const sets = hint ? hint.targetSets : rx.targetSets;
                    const showDelta =
                      hint &&
                      hint.deltaLabel !== 'Start' &&
                      hint.deltaLabel !== 'Utrzymaj';

                    return (
                      <div key={`${rx.exerciseId}-${idx}`} className="today-ex-row">
                        <div className="today-ex-name">
                          <span className="today-ex-num">{idx + 1}</span>
                          <span style={{ minWidth: 0 }}>{rx.name}</span>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                          <span className="target-red-chip">
                            {formatFullTarget(sets, reps, weightKg)}
                          </span>
                          {showDelta && hint && (
                            <span className={getDeltaPillClass(hint.action)}>
                              {hint.deltaLabel}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  style={{ minHeight: 52, fontSize: 16, fontWeight: 800, borderRadius: 14 }}
                  onClick={() => startWorkoutFromRoutine(displayedRoutine.id, true)}
                >
                  <Play size={19} fill="currentColor" />
                  Rozpocznij trening
                </button>
              </section>
            )}

            {/* MINI AI PROGRESS DASHBOARD */}
            <section className="ai-dashboard-card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 800, fontSize: 15 }}>
                  <Sparkles size={16} color="var(--primary)" />
                  Twój progres &amp; AI
                </span>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ minHeight: 32, padding: '0 8px', fontSize: 12, color: 'var(--primary)', fontWeight: 700 }}
                  onClick={() => setActiveTab('history')}
                >
                  Szczegóły →
                </button>
              </div>

              <div className="kpi-strip">
                <div className="kpi-tile kpi-tile-blue">
                  <span className="kpi-label">Treningi</span>
                  <span className="kpi-val">
                    {aiReport.totalWorkouts}/{aiReport.planTargetWorkouts}
                  </span>
                </div>
                <div className={strengthTileClass}>
                  <span className="kpi-label">Siła AI</span>
                  <span className="kpi-val">{strengthDisplay}</span>
                </div>
                <div className="kpi-tile kpi-tile-amber">
                  <span className="kpi-label">7 dni</span>
                  <span className="kpi-val">{aiReport.workoutsLast7Days}</span>
                </div>
              </div>

              <div className="ai-note-box">
                <div className="ai-note-head">
                  <span>{aiReport.headline}</span>
                  <span
                    className={
                      aiReport.trend === 'rising'
                        ? 'badge badge-green'
                        : aiReport.trend === 'fatigue'
                          ? 'badge badge-red'
                          : 'badge badge-blue'
                    }
                  >
                    {aiReport.trendLabel}
                  </span>
                </div>
                <ul className="ai-bullet-list">
                  {aiReport.insights.slice(0, 2).map((line, idx) => (
                    <li key={idx}>{line}</li>
                  ))}
                </ul>
              </div>

              {aiReport.topExercises.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                  {aiReport.topExercises.slice(0, 3).map((item) => {
                    const barPct = Math.max(
                      18,
                      Math.min(100, 50 + item.deltaPercent * 4),
                    );
                    const barColor =
                      item.deltaPercent > 0.5
                        ? 'var(--success)'
                        : item.deltaPercent < -1
                          ? 'var(--danger)'
                          : 'var(--primary)';
                    return (
                      <div key={item.exerciseId} className="progress-bar-row">
                        <div className="progress-bar-top">
                          <span style={{ fontWeight: 700, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {item.name}
                          </span>
                          <span className="mono" style={{ fontWeight: 700, color: barColor, flexShrink: 0 }}>
                            {item.latestBestWeightKg > 0 ? formatKg(item.latestBestWeightKg) : `${item.latestBestReps}×`} · {item.statusLabel}
                          </span>
                        </div>
                        <div className="progress-bar-track">
                          <div
                            className="progress-bar-fill"
                            style={{ width: `${barPct}%`, backgroundColor: barColor }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}

        {summaryModal}
      </div>
    );
  }

  // ============================
  // ACTIVE WORKOUT VIEW (COLOR-CODED)
  // ============================
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Sticky Telemetry Bar */}
      <div className="sticky-workout-bar">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div>
              <div className="muted-text" style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase' }}>
                Czas
              </div>
              <div className="mono" style={{ fontSize: 15, fontWeight: 800 }}>
                {formatElapsed(elapsedSeconds)}
              </div>
            </div>
            <div>
              <div className="muted-text" style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase' }}>
                Objętość
              </div>
              <div className="mono" style={{ fontSize: 15, fontWeight: 800 }}>
                {formatKg(liveMetrics.totalVolumeKg)}
              </div>
            </div>
            <div>
              <div className="muted-text" style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase' }}>
                Serie
              </div>
              <div className="mono" style={{ fontSize: 15, fontWeight: 800 }}>
                {liveMetrics.completedSets}/{liveMetrics.totalSets}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ color: 'var(--danger)' }}
              onClick={() => setConfirmCancel(true)}
            >
              Anuluj
            </button>
            <button
              type="button"
              className="btn btn-success btn-sm"
              onClick={handleFinish}
            >
              Zakończ
            </button>
          </div>
        </div>
      </div>

      {/* Voice dictation button */}
      <button
        type="button"
        className="btn btn-primary btn-block"
        style={{ minHeight: 46, fontSize: 14.5, fontWeight: 700 }}
        onClick={() => onOpenVoice(null)}
      >
        <Mic size={18} />
        Dyktuj serię głosem
      </button>

      {/* Instant Color Legend Strip */}
      <div className="color-legend-strip" aria-label="Legenda kolorów">
        <span className="legend-dot legend-red">● Cel</span>
        <span className="legend-dot legend-blue">● Wpisz wynik</span>
        <span className="legend-dot legend-amber">● Zapas</span>
        <span className="legend-dot legend-green">● Zrobione</span>
      </div>

      {/* Exercise Cards */}
      {activeWorkout.exercises.length === 0 ? (
        <div className="empty-state card">
          <Dumbbell size={28} />
          <p style={{ margin: 0, fontWeight: 700 }}>Brak ćwiczeń</p>
        </div>
      ) : (
        activeWorkout.exercises.map((exercise) => {
          const previousSets = getPreviousSetsForExercise(exercise.exerciseId);
          const targetHint = activePlanMap.get(exercise.exerciseId);
          const routineEx = activeRoutine?.exercises.find(
            (r) => r.exerciseId === exercise.exerciseId,
          );
          const targetWeightKg = targetHint
            ? targetHint.targetWeightKg
            : (routineEx?.startingWeightKg ?? 0);
          const targetReps = targetHint ? targetHint.targetReps : exercise.repRangeMin;
          const targetRir = targetHint ? targetHint.targetRir : exercise.targetRir;
          const targetSets = targetHint ? targetHint.targetSets : exercise.sets.length;
          const prevInfo = formatPreviousCompact(previousSets, targetHint);
          const shortCellTarget = formatShortTarget(targetWeightKg, targetReps);
          let workingIdx = 0;

          return (
            <section key={exercise.id} className="exercise-card">
              {/* Exercise header */}
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6 }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <h2 style={{ fontSize: 16, fontWeight: 800, margin: 0, lineHeight: 1.25 }}>
                    {exercise.name}
                  </h2>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 5, flexWrap: 'wrap' }}>
                    <span className="badge badge-blue">{exercise.muscleGroup}</span>
                    {targetHint?.deltaLabel && targetHint.deltaLabel !== 'Start' && (
                      <span className={getDeltaPillClass(targetHint.action)}>
                        {targetHint.deltaLabel}
                      </span>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    style={{ width: 40, height: 40, color: 'var(--primary)' }}
                    onClick={() => setInfoExercise(exercise)}
                    aria-label={`Wskazówki: ${exercise.name}`}
                    title="Wskazówki i tempo"
                  >
                    <Info size={19} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    style={{ width: 40, height: 40, color: 'var(--primary)' }}
                    onClick={() => onOpenVoice(exercise)}
                    aria-label={`Dyktuj ${exercise.name}`}
                    title="Dyktuj serię"
                  >
                    <Mic size={19} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    style={{ width: 38, height: 38, color: 'var(--ink-muted)' }}
                    onClick={() => removeExerciseFromActiveWorkout(exercise.id)}
                    aria-label={`Usuń ${exercise.name}`}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>

              {/* 2-Box Side-by-Side Comparison: POPRZEDNIO vs RED CEL NA DZIŚ */}
              <div className="compare-grid">
                <div className="prev-box">
                  <span className="prev-box-label">Poprzednio</span>
                  <span className="prev-box-value">{prevInfo.main}</span>
                  {prevInfo.sub && <span className="prev-box-sub">{prevInfo.sub}</span>}
                </div>

                <div className="target-red-box">
                  <div className="target-red-label">
                    <span>Cel na dziś</span>
                    {targetHint?.deltaLabel && targetHint.deltaLabel !== 'Start' ? (
                      <span className={getDeltaPillClass(targetHint.action)}>
                        {targetHint.deltaLabel}
                      </span>
                    ) : null}
                  </div>
                  <span className="target-red-value">
                    {formatFullTarget(targetSets, targetReps, targetWeightKg)}
                  </span>
                  <span className="target-red-sub">
                    Zapas (RIR): {targetRir} · Tempo {exercise.tempo}
                  </span>
                </div>
              </div>

              {/* 6-Column Color-Coded Set Table */}
              <div className="set-grid-v2" style={{ marginTop: 12, paddingBottom: 4 }}>
                <span className="set-col-head muted-text">#</span>
                <span className="set-col-head set-col-red">Cel</span>
                <span className="set-col-head set-col-blue">Kg</span>
                <span className="set-col-head set-col-blue">Powt.</span>
                <span className="set-col-head set-col-amber">Zapas</span>
                <span className="set-col-head set-col-green">✓</span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {exercise.sets.map((s, idx) => {
                  if (s.setType === 'normal') workingIdx += 1;
                  const setLabel = getSetBadgeLabel(s.setType, workingIdx);
                  const rowDone = s.completed;

                  return (
                    <div
                      key={s.id}
                      className={`set-grid-v2 set-row-v2${rowDone ? ' set-row-v2-done' : ''}`}
                    >
                      <button
                        type="button"
                        onClick={() => cycleSetType(exercise.id, s.id)}
                        aria-label={`Typ serii ${setLabel}`}
                        style={{
                          width: 30,
                          height: 36,
                          borderRadius: 8,
                          border: '1px solid var(--border)',
                          backgroundColor:
                            s.setType === 'warmup'
                              ? 'var(--warning-soft)'
                              : s.setType === 'drop'
                                ? 'var(--danger-soft)'
                                : 'var(--surface-subtle)',
                          color:
                            s.setType === 'warmup'
                              ? 'var(--warning-ink)'
                              : s.setType === 'drop'
                                ? 'var(--danger-ink)'
                                : 'var(--ink)',
                          fontWeight: 800,
                          fontSize: 12,
                          fontFamily: 'var(--font-mono)',
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      >
                        {setLabel}
                      </button>

                      <span className="set-cel-pill" title="Cel na tę serię">
                        {shortCellTarget}
                      </span>

                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.5"
                        min="0"
                        className="set-input-blue"
                        aria-label={`Ciężar kg seria ${idx + 1}`}
                        value={s.weightKg}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          updateActiveSet(exercise.id, s.id, {
                            weightKg: Number.isFinite(val) && val >= 0 ? val : 0,
                          });
                        }}
                      />

                      <input
                        type="number"
                        inputMode="numeric"
                        step="1"
                        min="0"
                        className="set-input-blue"
                        aria-label={`Powtórzenia seria ${idx + 1}`}
                        value={s.reps}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          updateActiveSet(exercise.id, s.id, {
                            reps: Number.isFinite(val) && val >= 0 ? val : 0,
                          });
                        }}
                      />

                      <input
                        type="number"
                        inputMode="numeric"
                        step="1"
                        min="0"
                        max="5"
                        className="set-input-amber"
                        aria-label={`Zapas RIR seria ${idx + 1}`}
                        value={s.rir}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          updateActiveSet(exercise.id, s.id, {
                            rir: Number.isFinite(val) ? Math.max(0, Math.min(5, val)) : 0,
                          });
                        }}
                      />

                      <button
                        type="button"
                        onClick={() =>
                          updateActiveSet(exercise.id, s.id, { completed: !s.completed })
                        }
                        aria-label={rowDone ? 'Odznacz serię' : 'Zapisz serię'}
                        aria-pressed={rowDone}
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 12,
                          border: rowDone ? 'none' : '1.5px solid var(--border-strong)',
                          backgroundColor: rowDone ? 'var(--success)' : 'var(--surface)',
                          color: rowDone ? '#ffffff' : 'var(--ink-muted)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      >
                        <Check size={20} strokeWidth={2.8} />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ flex: 1, minHeight: 40, fontSize: 13 }}
                  onClick={() => addSetToActiveExercise(exercise.id)}
                >
                  <Plus size={15} />
                  Dodaj serię
                </button>
                {exercise.sets.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ minHeight: 40, padding: '0 12px', fontSize: 12, color: 'var(--ink-muted)' }}
                    onClick={() => {
                      const last = exercise.sets[exercise.sets.length - 1];
                      if (last) removeSetFromActiveExercise(exercise.id, last.id);
                    }}
                  >
                    Usuń ostatnią
                  </button>
                )}
              </div>
            </section>
          );
        })
      )}

      <button
        type="button"
        className="btn btn-secondary btn-block"
        style={{ minHeight: 46 }}
        onClick={() => setPickerOpen(true)}
      >
        <Plus size={18} />
        Dodaj ćwiczenie
      </button>

      <button
        type="button"
        className="btn btn-success btn-block"
        style={{ minHeight: 50, fontSize: 16, fontWeight: 800 }}
        onClick={handleFinish}
      >
        <Check size={20} strokeWidth={2.6} />
        Zakończ trening
      </button>

      {/* Per-Exercise Tips & Tempo Modal (hidden until tapped!) */}
      {infoExercise && infoData && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Wskazówki: ${infoExercise.name}`}
          onClick={() => setInfoExercise(null)}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
                  {infoExercise.name}
                </h2>
                <span className="muted-text" style={{ fontSize: 12 }}>
                  Wskazówki i tempo
                </span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setInfoExercise(null)}
                aria-label="Zamknij"
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="card-subtle" style={{ padding: 12 }}>
                <div className="field-label" style={{ marginBottom: 4 }}>Technika</div>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>{infoData.tip}</p>
              </div>

              {infoData.hint?.reason && (
                <div className="target-red-box">
                  <span className="target-red-label">Dlaczego taki cel?</span>
                  <p style={{ margin: 0, fontSize: 13, color: 'var(--ink)', lineHeight: 1.45 }}>
                    {infoData.hint.reason}
                  </p>
                </div>
              )}

              <div className="card-subtle" style={{ padding: 12 }}>
                <div className="field-label" style={{ marginBottom: 6 }}>
                  Tempo ({infoExercise.tempo})
                </div>
                <div className="muted-text" style={{ fontSize: 12, marginBottom: 8 }}>
                  {infoData.tempoGuide}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {TEMPO_OPTIONS.map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={`chip mono${infoExercise.tempo === t ? ' chip-active' : ''}`}
                      style={{ minHeight: 36 }}
                      onClick={() => {
                        updateActiveExerciseTempo(infoExercise.id, t);
                        setInfoExercise({ ...infoExercise, tempo: t });
                      }}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              {activeRoutine?.notes && (
                <div className="card-subtle" style={{ padding: 12 }}>
                  <div className="field-label" style={{ marginBottom: 4 }}>
                    Rozgrzewka dnia
                  </div>
                  <p
                    className="muted-text"
                    style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5, whiteSpace: 'pre-line' }}
                  >
                    {activeRoutine.notes}
                  </p>
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-primary btn-block"
                onClick={() => setInfoExercise(null)}
              >
                Rozumiem
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel confirmation modal */}
      {confirmCancel && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Anulować trening?"
          onClick={() => setConfirmCancel(false)}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Anulować trening?</h2>
            </div>
            <div className="modal-body">
              <p className="muted-text" style={{ margin: 0, fontSize: 14 }}>
                Wpisane serie z tej sesji zostaną usunięte.
              </p>
            </div>
            <div className="modal-footer" style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ flex: 1 }}
                onClick={() => setConfirmCancel(false)}
              >
                Wróć
              </button>
              <button
                type="button"
                className="btn btn-danger"
                style={{ flex: 1 }}
                onClick={() => {
                  setConfirmCancel(false);
                  cancelActiveWorkout();
                }}
              >
                Anuluj sesję
              </button>
            </div>
          </div>
        </div>
      )}

      <ExercisePickerModal
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(ex) => {
          addExerciseToActiveWorkout(ex);
          setPickerOpen(false);
        }}
      />

      {summaryModal}
    </div>
  );
};

export default WorkoutView;
