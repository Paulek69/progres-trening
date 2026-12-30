import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Dumbbell,
  Flame,
  Mic,
  Play,
  Plus,
  Share2,
  StickyNote,
  Timer,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { useApp, type FinishWorkoutResult } from '../context/AppContext';
import { STARTER_SPLITS } from '../data/exercises';
import { formatKg, parseTempo } from '../lib/progressionEngine';
import { formatWorkoutShareText } from '../lib/shareCodec';
import { ExercisePickerModal } from '../components/ExercisePickerModal';
import type {
  LoggedExercise,
  LoggedSet,
  NextPlanExercise,
  ProgressionAction,
} from '../types/workout';

interface WorkoutViewProps {
  onOpenVoice: (target?: LoggedExercise | null) => void;
  onOpenShare: (routineId?: string) => void;
}

const TEMPO_PRESETS = [
  '2-0-1-0',
  '2-1-1-0',
  '3-0-1-0',
  '3-1-1-0',
  '3-2-1-0',
  '4-1-1-0',
  '2-0-X-0',
  '1-0-1-0',
];

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function getActionBadgeClass(action: ProgressionAction): string {
  if (action === 'increase_weight' || action === 'increase_reps') {
    return 'badge badge-green';
  }
  if (action === 'tempo_fix' || action === 'deload') {
    return 'badge badge-amber';
  }
  return 'badge badge-neutral';
}

function getRecordLabel(type: 'weight' | 'e1rm' | 'volume'): string {
  if (type === 'weight') return 'Rekord ciężaru';
  if (type === 'e1rm') return 'Rekord e1RM';
  return 'Rekord objętości';
}

function formatPrevSet(prev?: LoggedSet): string {
  if (!prev) return '—';
  const weight = prev.weightKg > 0 ? formatKg(prev.weightKg).replace(' kg', '') : 'Ciało';
  return `${weight}×${prev.reps}`;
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
  onOpenShare,
}) => {
  const {
    routines,
    nextPlan,
    activeWorkout,
    elapsedSeconds,
    installStarterSplit,
    startWorkoutFromRoutine,
    startEmptyWorkout,
    cancelActiveWorkout,
    updateWorkoutNotes,
    addExerciseToActiveWorkout,
    removeExerciseFromActiveWorkout,
    updateActiveExerciseTempo,
    addSetToActiveExercise,
    removeSetFromActiveExercise,
    updateActiveSet,
    cycleSetType,
    startRest,
    finishWorkout,
    getPreviousSetsForExercise,
    showToast,
  } = useApp();

  const [pickerOpen, setPickerOpen] = useState(false);
  const [notesExpanded, setNotesExpanded] = useState(false);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [exerciseToRemove, setExerciseToRemove] = useState<LoggedExercise | null>(null);
  const [tempoModalExercise, setTempoModalExercise] = useState<LoggedExercise | null>(null);
  const [customTempoInput, setCustomTempoInput] = useState('');
  const [summary, setSummary] = useState<FinishWorkoutResult | null>(null);

  const sortedRoutines = useMemo(
    () => [...routines].sort((a, b) => a.orderIndex - b.orderIndex),
    [routines]
  );

  const liveStats = useMemo(() => {
    if (!activeWorkout) {
      return { completedSets: 0, totalSets: 0, volumeKg: 0 };
    }
    let completedSets = 0;
    let totalSets = 0;
    let volumeKg = 0;
    for (const ex of activeWorkout.exercises) {
      for (const s of ex.sets) {
        totalSets += 1;
        if (s.completed) {
          completedSets += 1;
          if (s.setType !== 'warmup') {
            volumeKg += s.weightKg * s.reps;
          }
        }
      }
    }
    return {
      completedSets,
      totalSets,
      volumeKg: Math.round(volumeKg * 10) / 10,
    };
  }, [activeWorkout]);

  const nextPlanMap = useMemo(() => {
    const map = new Map<string, NextPlanExercise>();
    if (nextPlan && activeWorkout && nextPlan.routineId === activeWorkout.routineId) {
      for (const item of nextPlan.exercises) {
        map.set(item.exerciseId, item);
      }
    }
    return map;
  }, [nextPlan, activeWorkout]);

  const handleFinish = () => {
    const result = finishWorkout();
    if (result) {
      setSummary(result);
      setNotesExpanded(false);
    }
  };

  const handleShareSummary = async () => {
    if (!summary) return;
    const text = formatWorkoutShareText(summary.workout);
    const copied = await copyTextSafe(text);
    if (copied) {
      showToast('Skopiowano podsumowanie treningu!', 'success');
    } else {
      showToast('Nie udało się skopiować tekstu.', 'error');
    }
  };

  const openTempoPicker = (exercise: LoggedExercise) => {
    setTempoModalExercise(exercise);
    setCustomTempoInput(exercise.tempo);
  };

  const applyTempo = (tempo: string) => {
    if (!tempoModalExercise) return;
    const trimmed = tempo.trim();
    if (!trimmed) return;
    updateActiveExerciseTempo(tempoModalExercise.id, trimmed);
    setTempoModalExercise(null);
  };

  const handleNumberChange = (
    exerciseId: string,
    setId: string,
    field: 'weightKg' | 'reps' | 'rir',
    raw: string
  ) => {
    if (raw === '') {
      updateActiveSet(exerciseId, setId, { [field]: 0 });
      return;
    }
    const parsed = Number(raw.replace(',', '.'));
    if (Number.isNaN(parsed)) return;
    const clamped =
      field === 'rir'
        ? Math.max(0, Math.min(5, Math.round(parsed)))
        : field === 'reps'
          ? Math.max(0, Math.round(parsed))
          : Math.max(0, Math.round(parsed * 100) / 100);
    updateActiveSet(exerciseId, setId, { [field]: clamped });
  };

  const renderSummaryModal = () => {
    if (!summary) return null;
    const { workout, nextPlan: generatedNext } = summary;
    const highlightedDeltas = generatedNext?.exercises.slice(0, 6) ?? [];

    return (
      <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Podsumowanie treningu">
        <div className="modal-sheet">
          <div className="modal-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span
                className="badge badge-green"
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: '50%',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 0,
                }}
              >
                <Check size={20} strokeWidth={2.5} />
              </span>
              <div>
                <h2 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>Trening zapisany!</h2>
                <p className="muted-text" style={{ margin: '2px 0 0', fontSize: 13 }}>
                  {workout.routineName}
                </p>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={() => setSummary(null)}
              aria-label="Zamknij podsumowanie"
            >
              <X size={20} />
            </button>
          </div>

          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
              <div className="stat-card">
                <span className="muted-text" style={{ fontSize: 12 }}>Czas</span>
                <strong className="mono" style={{ fontSize: 20 }}>
                  {formatDuration(workout.durationSeconds)}
                </strong>
              </div>
              <div className="stat-card">
                <span className="muted-text" style={{ fontSize: 12 }}>Objętość</span>
                <strong className="mono" style={{ fontSize: 20 }}>
                  {formatKg(workout.totalVolumeKg)}
                </strong>
              </div>
              <div className="stat-card">
                <span className="muted-text" style={{ fontSize: 12 }}>Ukończone serie</span>
                <strong className="mono" style={{ fontSize: 20 }}>{workout.totalSets}</strong>
              </div>
              <div className="stat-card">
                <span className="muted-text" style={{ fontSize: 12 }}>Powtórzenia</span>
                <strong className="mono" style={{ fontSize: 20 }}>{workout.totalReps}</strong>
              </div>
            </div>

            {workout.personalRecords.length > 0 && (
              <div className="card-subtle" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 14 }}>
                  <Trophy size={16} color="var(--warning)" />
                  <span>Nowe rekordy ({workout.personalRecords.length})</span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {workout.personalRecords.map((pr, idx) => (
                    <span key={`${pr.exerciseId}-${pr.type}-${idx}`} className="badge badge-amber">
                      {pr.exerciseName} · {getRecordLabel(pr.type)} ({formatKg(pr.value)})
                    </span>
                  ))}
                </div>
              </div>
            )}

            {generatedNext && (
              <div className="card-subtle" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Automatycznie przygotowany następny trening
                  </div>
                  <div style={{ fontSize: 16, fontWeight: 700, marginTop: 2 }}>
                    {generatedNext.routineName}
                  </div>
                  <p className="muted-text" style={{ fontSize: 13, margin: '4px 0 0' }}>
                    {generatedNext.summaryNote}
                  </p>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {highlightedDeltas.map((ex) => (
                    <div
                      key={ex.exerciseId}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        paddingTop: 8,
                        borderTop: '1px solid var(--border)',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {ex.name}
                        </div>
                        <div className="muted-text mono" style={{ fontSize: 12 }}>
                          {ex.targetSets}×{ex.targetReps} · {ex.targetWeightKg > 0 ? formatKg(ex.targetWeightKg) : 'Dobierz ciężar'} · RIR {ex.targetRir}
                        </div>
                      </div>
                      <span className={getActionBadgeClass(ex.action)} style={{ flexShrink: 0 }}>
                        {ex.deltaLabel}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="modal-footer" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ flex: 1, minHeight: 44 }}
              onClick={handleShareSummary}
            >
              <Share2 size={17} />
              Udostępnij wynik
            </button>
            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: 1, minHeight: 44 }}
              onClick={() => setSummary(null)}
            >
              Super, gotowe!
            </button>
          </div>
        </div>
      </div>
    );
  };

  if (!activeWorkout) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {routines.length === 0 ? (
          <>
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="badge badge-blue" style={{ width: 40, height: 40, borderRadius: 12, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
                  <Dumbbell size={20} />
                </span>
                <div>
                  <h1 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>Zacznij swój trening</h1>
                  <p className="muted-text" style={{ fontSize: 13, margin: '2px 0 0' }}>
                    Wybierz gotowy plan startowy jednym dotknięciem albo uruchom pustą sesję.
                  </p>
                </div>
              </div>

              <button
                type="button"
                className="btn btn-secondary btn-block"
                onClick={startEmptyWorkout}
              >
                <Plus size={18} />
                Pusty trening
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h2 className="section-title" style={{ margin: '4px 0 0' }}>
                Gotowe plany startowe
              </h2>
              {STARTER_SPLITS.map((split) => (
                <div
                  key={split.id}
                  className="card"
                  style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>{split.name}</h3>
                        {split.audienceTag && (
                          <span className="badge badge-amber">{split.audienceTag}</span>
                        )}
                      </div>
                      <p className="muted-text" style={{ fontSize: 13, margin: '4px 0 0' }}>
                        {split.subtitle}
                      </p>
                    </div>
                    <span className="badge badge-blue" style={{ flexShrink: 0 }}>
                      {split.daysPerWeek}
                    </span>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {split.routines.map((r) => (
                      <span key={r.name} className="badge badge-neutral">
                        {r.name} ({r.exercises.length} ćw.)
                      </span>
                    ))}
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary btn-block"
                    onClick={() => installStarterSplit(split.id)}
                  >
                    <Play size={16} />
                    Wgraj plan
                  </button>
                </div>
              ))}
            </div>
          </>
        ) : (
          <>
            {nextPlan && (
              <section
                className="card"
                aria-label="Twój następny trening"
                style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                  <div>
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: 12,
                        fontWeight: 700,
                        color: 'var(--primary)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                      }}
                    >
                      <Flame size={14} />
                      Twój następny trening
                    </div>
                    <h1 style={{ fontSize: 22, fontWeight: 800, margin: '4px 0 0', lineHeight: 1.2 }}>
                      {nextPlan.routineName}
                    </h1>
                    <p className="muted-text" style={{ fontSize: 13, margin: '4px 0 0' }}>
                      {nextPlan.summaryNote}
                    </p>
                  </div>
                  <span className="badge badge-blue" style={{ flexShrink: 0 }}>
                    {nextPlan.exercises.length} ćw.
                  </span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {nextPlan.exercises.map((ex) => (
                    <div
                      key={ex.exerciseId}
                      style={{
                        padding: '10px 0',
                        borderTop: '1px solid var(--border)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: 10,
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: 14 }}>{ex.name}</div>
                        <div
                          className="mono"
                          style={{
                            fontSize: 12,
                            marginTop: 3,
                            color: 'var(--ink)',
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: '2px 8px',
                          }}
                        >
                          <span>
                            {ex.targetSets}×{ex.targetReps} @ RIR {ex.targetRir}
                          </span>
                          <span>
                            {ex.targetWeightKg > 0 ? formatKg(ex.targetWeightKg) : 'Dobierz ciężar'}
                          </span>
                          <span className="muted-text">tempo {ex.tempo}</span>
                        </div>
                        {ex.previousSummary && (
                          <div className="muted-text" style={{ fontSize: 12, marginTop: 2 }}>
                            Poprz.: {ex.previousSummary}
                          </div>
                        )}
                        {ex.reason && (
                          <div className="muted-text" style={{ fontSize: 12, marginTop: 2 }}>
                            {ex.reason}
                          </div>
                        )}
                      </div>
                      <span className={getActionBadgeClass(ex.action)} style={{ flexShrink: 0 }}>
                        {ex.deltaLabel}
                      </span>
                    </div>
                  ))}
                </div>

                {(() => {
                  const matchedRoutine = routines.find((r) => r.id === nextPlan.routineId);
                  if (!matchedRoutine?.notes?.trim()) return null;
                  return (
                    <details
                      style={{
                        backgroundColor: 'var(--surface-subtle)',
                        borderRadius: 12,
                        padding: '10px 12px',
                        fontSize: 13,
                        border: '1px solid var(--border)',
                      }}
                    >
                      <summary
                        style={{
                          cursor: 'pointer',
                          fontWeight: 600,
                          color: 'var(--ink)',
                          listStyle: 'none',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <StickyNote size={15} color="var(--primary)" />
                        Rozgrzewka i wskazówki dnia
                      </summary>
                      <p
                        className="muted-text"
                        style={{
                          margin: '8px 0 0',
                          lineHeight: 1.5,
                          whiteSpace: 'pre-line',
                          fontSize: 12.5,
                        }}
                      >
                        {matchedRoutine.notes}
                      </p>
                    </details>
                  );
                })()}

                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  style={{ minHeight: 48, fontSize: 15 }}
                  onClick={() => startWorkoutFromRoutine(nextPlan.routineId, true)}
                >
                  <Play size={18} fill="currentColor" />
                  Rozpocznij następny trening
                </button>
              </section>
            )}

            <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <h2 className="section-title" style={{ margin: 0 }}>
                  {nextPlan ? 'Wybierz inny dzień' : 'Twoje dni treningowe'}
                </h2>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={startEmptyWorkout}
                >
                  <Plus size={16} />
                  Pusty trening
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {sortedRoutines.map((routine) => {
                  const setsTotal = routine.exercises.reduce((acc, ex) => acc + ex.targetSets, 0);
                  const isNext = nextPlan?.routineId === routine.id;
                  return (
                    <div
                      key={routine.id}
                      className="card"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        padding: 14,
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 700, fontSize: 15 }}>{routine.name}</span>
                          {isNext && <span className="badge badge-blue">Następny</span>}
                        </div>
                        <div className="muted-text" style={{ fontSize: 13, marginTop: 2 }}>
                          {routine.exercises.length} ćw. · {setsTotal} serii
                          {routine.splitGroup ? ` · ${routine.splitGroup}` : ''}
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          onClick={() => onOpenShare(routine.id)}
                          aria-label={`Udostępnij plan ${routine.name}`}
                        >
                          <Share2 size={18} />
                        </button>
                        <button
                          type="button"
                          className={isNext ? 'btn btn-primary' : 'btn btn-secondary'}
                          onClick={() => startWorkoutFromRoutine(routine.id, isNext)}
                        >
                          Start
                          <ChevronRight size={16} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                className="btn btn-secondary btn-block"
                onClick={startEmptyWorkout}
              >
                <Plus size={17} />
                Pusty trening
              </button>
            </section>
          </>
        )}

        {renderSummaryModal()}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Sticky workout telemetry bar */}
      <div className="sticky-workout-bar">
        <div style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0, flexWrap: 'wrap' }}>
            <div>
              <div className="muted-text" style={{ fontSize: 11, fontWeight: 600 }}>Czas</div>
              <div className="mono" style={{ fontSize: 15, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>
                <Clock size={13} />
                {formatDuration(elapsedSeconds)}
              </div>
            </div>
            <div>
              <div className="muted-text" style={{ fontSize: 11, fontWeight: 600 }}>Objętość</div>
              <div className="mono" style={{ fontSize: 15, fontWeight: 700 }}>
                {formatKg(liveStats.volumeKg)}
              </div>
            </div>
            <div>
              <div className="muted-text" style={{ fontSize: 11, fontWeight: 600 }}>Serie</div>
              <div className="mono" style={{ fontSize: 15, fontWeight: 700 }}>
                {liveStats.completedSets}/{liveStats.totalSets}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ padding: '0 10px', fontSize: 13 }}
              onClick={() => setConfirmCancelOpen(true)}
            >
              Anuluj
            </button>
            <button
              type="button"
              className="btn btn-success"
              style={{ padding: '0 14px', fontSize: 14 }}
              onClick={handleFinish}
            >
              Zakończ
            </button>
          </div>
        </div>
      </div>

      {/* Voice dictation primary shortcut */}
      <button
        type="button"
        className="btn btn-primary btn-block"
        style={{ minHeight: 48, fontSize: 15 }}
        onClick={() => onOpenVoice(null)}
      >
        <Mic size={19} />
        Dyktuj serię głosem
      </button>

      {/* Title + collapsible workout notes */}
      <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <h1 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>
            {activeWorkout.routineName}
          </h1>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ fontSize: 13, minHeight: 36, padding: '0 10px' }}
            onClick={() => setNotesExpanded((prev) => !prev)}
          >
            <StickyNote size={15} />
            Notatka
            {notesExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
        </div>

        {notesExpanded && (
          <textarea
            className="textarea"
            rows={2}
            placeholder="Notatki do treningu (samopoczucie, wskazówki techniczne)..."
            value={activeWorkout.notes}
            onChange={(e) => updateWorkoutNotes(e.target.value)}
          />
        )}

        {(() => {
          const activeRoutine = routines.find((r) => r.id === activeWorkout.routineId);
          if (!activeRoutine?.notes?.trim()) return null;
          return (
            <details
              style={{
                backgroundColor: 'var(--surface-subtle)',
                borderRadius: 10,
                padding: '8px 12px',
                fontSize: 13,
                border: '1px solid var(--border)',
              }}
            >
              <summary
                style={{
                  cursor: 'pointer',
                  fontWeight: 600,
                  color: 'var(--ink)',
                  listStyle: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <StickyNote size={14} color="var(--primary)" />
                Rozgrzewka i wskazówki dnia
              </summary>
              <p
                className="muted-text"
                style={{
                  margin: '8px 0 0',
                  lineHeight: 1.5,
                  whiteSpace: 'pre-line',
                  fontSize: 12.5,
                }}
              >
                {activeRoutine.notes}
              </p>
            </details>
          );
        })()}
      </div>

      {/* Active exercises */}
      {activeWorkout.exercises.length === 0 ? (
        <div className="empty-state card">
          <Dumbbell size={28} />
          <p style={{ margin: 0, fontWeight: 600 }}>Brak ćwiczeń w tej sesji</p>
          <p className="muted-text" style={{ margin: 0, fontSize: 13 }}>
            Dodaj pierwsze ćwiczenie przyciskiem poniżej albo podyktuj je głosem.
          </p>
        </div>
      ) : (
        activeWorkout.exercises.map((exercise) => {
          const previousSets = getPreviousSetsForExercise(exercise.exerciseId);
          const targetHint = nextPlanMap.get(exercise.exerciseId);
          const parsedTempo = parseTempo(exercise.tempo);
          let workingIdx = 0;

          return (
            <section key={exercise.id} className="exercise-card">
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0, lineHeight: 1.3 }}>
                    {exercise.name}
                  </h2>
                  <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                    <span className="badge badge-neutral">{exercise.muscleGroup}</span>
                    <button
                      type="button"
                      className="chip mono"
                      style={{ minHeight: 28, padding: '2px 10px', fontSize: 12 }}
                      onClick={() => openTempoPicker(exercise)}
                      title="Zmień tempo"
                    >
                      Tempo {exercise.tempo} ({parsedTempo.totalTutSec}s)
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-icon"
                    onClick={() => onOpenVoice(exercise)}
                    aria-label={`Dyktuj serię dla ${exercise.name}`}
                  >
                    <Mic size={18} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    onClick={() => {
                      if (exercise.sets.some((s) => s.completed)) {
                        setExerciseToRemove(exercise);
                      } else {
                        removeExerciseFromActiveWorkout(exercise.id);
                      }
                    }}
                    aria-label={`Usuń ćwiczenie ${exercise.name}`}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              </div>

              {targetHint && (
                <div
                  className="muted-text"
                  style={{
                    fontSize: 12,
                    marginTop: 8,
                    display: 'flex',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '4px 8px',
                  }}
                >
                  <span>
                    Cel: <strong style={{ color: 'var(--ink)' }} className="mono">
                      {targetHint.targetSets}×{targetHint.targetReps} · {targetHint.targetWeightKg > 0 ? formatKg(targetHint.targetWeightKg) : 'Dobierz ciężar'} · RIR {targetHint.targetRir}
                    </strong>
                  </span>
                  <span className={getActionBadgeClass(targetHint.action)}>
                    {targetHint.deltaLabel}
                  </span>
                </div>
              )}

              {/* Set table header */}
              <div
                className="set-grid"
                style={{
                  marginTop: 12,
                  paddingBottom: 6,
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--ink-muted)',
                  letterSpacing: '0.03em',
                }}
              >
                <span style={{ textAlign: 'center' }}>SERIA</span>
                <span style={{ textAlign: 'center' }}>POPRZ.</span>
                <span style={{ textAlign: 'center' }}>KG</span>
                <span style={{ textAlign: 'center' }}>POWT.</span>
                <span style={{ textAlign: 'center' }}>RIR</span>
                <span style={{ textAlign: 'center' }}>✓</span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {exercise.sets.map((s, idx) => {
                  const isWarmup = s.setType === 'warmup';
                  const isDrop = s.setType === 'drop';
                  const prev = previousSets[workingIdx] ?? previousSets[idx];
                  if (!isWarmup) {
                    workingIdx += 1;
                  }
                  const setLabel = isWarmup ? 'R' : isDrop ? 'D' : String(workingIdx);

                  return (
                    <div
                      key={s.id}
                      className={`set-grid set-row${s.completed ? ' set-row-completed' : ''}`}
                      style={{ alignItems: 'center' }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
                        <button
                          type="button"
                          onClick={() => cycleSetType(exercise.id, s.id)}
                          aria-label={`Typ serii ${setLabel} (dotknij, aby zmienić)`}
                          title="Dotknij: normalna / rozgrzewka (R) / drop (D)"
                          className={
                            isWarmup
                              ? 'badge badge-amber mono'
                              : isDrop
                                ? 'badge badge-blue mono'
                                : 'badge badge-neutral mono'
                          }
                          style={{
                            minWidth: 34,
                            height: 40,
                            border: 'none',
                            cursor: 'pointer',
                            fontWeight: 700,
                            fontSize: 13,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {setLabel}
                        </button>
                      </div>

                      <span
                        className="muted-text mono"
                        style={{ fontSize: 12, textAlign: 'center', whiteSpace: 'nowrap' }}
                      >
                        {formatPrevSet(prev)}
                      </span>

                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.5"
                        min="0"
                        className="input mono"
                        style={{
                          textAlign: 'center',
                          padding: '0 4px',
                          minHeight: 42,
                          fontSize: 14,
                          fontWeight: 600,
                        }}
                        aria-label={`Ciężar w kg dla serii ${idx + 1}`}
                        value={s.weightKg === 0 ? '' : s.weightKg}
                        placeholder="0"
                        onFocus={(e) => e.currentTarget.select()}
                        onChange={(e) =>
                          handleNumberChange(exercise.id, s.id, 'weightKg', e.target.value)
                        }
                      />

                      <input
                        type="number"
                        inputMode="numeric"
                        step="1"
                        min="0"
                        className="input mono"
                        style={{
                          textAlign: 'center',
                          padding: '0 4px',
                          minHeight: 42,
                          fontSize: 14,
                          fontWeight: 600,
                        }}
                        aria-label={`Powtórzenia dla serii ${idx + 1}`}
                        value={s.reps === 0 ? '' : s.reps}
                        placeholder="0"
                        onFocus={(e) => e.currentTarget.select()}
                        onChange={(e) =>
                          handleNumberChange(exercise.id, s.id, 'reps', e.target.value)
                        }
                      />

                      <input
                        type="number"
                        inputMode="numeric"
                        step="1"
                        min="0"
                        max="5"
                        className="input mono"
                        style={{
                          textAlign: 'center',
                          padding: '0 4px',
                          minHeight: 42,
                          fontSize: 14,
                          fontWeight: 600,
                        }}
                        aria-label={`Zapas RIR dla serii ${idx + 1}`}
                        value={s.rir}
                        onFocus={(e) => e.currentTarget.select()}
                        onChange={(e) =>
                          handleNumberChange(exercise.id, s.id, 'rir', e.target.value)
                        }
                      />

                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
                        <button
                          type="button"
                          className={s.completed ? 'btn btn-success' : 'btn btn-secondary'}
                          style={{
                            width: 44,
                            height: 44,
                            minWidth: 44,
                            minHeight: 44,
                            padding: 0,
                          }}
                          aria-label={s.completed ? 'Odznacz serię' : 'Zatwierdź serię'}
                          aria-pressed={s.completed}
                          onClick={() =>
                            updateActiveSet(exercise.id, s.id, { completed: !s.completed })
                          }
                        >
                          <Check size={19} strokeWidth={2.6} />
                        </button>
                      </div>

                      {exercise.sets.length > 1 && (
                        <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end', marginTop: -2 }}>
                          <button
                            type="button"
                            className="btn btn-ghost"
                            style={{
                              minHeight: 24,
                              padding: '0 6px',
                              fontSize: 11,
                              color: 'var(--ink-muted)',
                            }}
                            onClick={() => removeSetFromActiveExercise(exercise.id, s.id)}
                            aria-label={`Usuń serię ${idx + 1}`}
                          >
                            <X size={12} /> Usuń serię
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ flex: 1, minHeight: 42 }}
                  onClick={() => addSetToActiveExercise(exercise.id)}
                >
                  <Plus size={16} />
                  Dodaj serię
                </button>
                <button
                  type="button"
                  className="btn btn-ghost mono"
                  style={{ minHeight: 42, fontSize: 13 }}
                  onClick={() => startRest(exercise.restSeconds, exercise.name)}
                >
                  <Timer size={15} />
                  {exercise.restSeconds}s
                </button>
              </div>
            </section>
          );
        })
      )}

      {/* Bottom workout actions */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingBottom: 12 }}>
        <button
          type="button"
          className="btn btn-secondary btn-block"
          onClick={() => setPickerOpen(true)}
        >
          <Plus size={18} />
          Dodaj ćwiczenie
        </button>
        <button
          type="button"
          className="btn btn-success btn-block"
          style={{ minHeight: 48, fontSize: 15 }}
          onClick={handleFinish}
        >
          <Check size={19} strokeWidth={2.5} />
          Zakończ trening
        </button>
      </div>

      {/* Exercise picker */}
      <ExercisePickerModal
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(exercise) => {
          addExerciseToActiveWorkout(exercise);
          setPickerOpen(false);
        }}
        title="Dodaj ćwiczenie do treningu"
      />

      {/* Tempo picker modal */}
      {tempoModalExercise && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Wybierz tempo"
          onClick={() => setTempoModalExercise(null)}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Tempo ćwiczenia</h3>
                <p className="muted-text" style={{ margin: '2px 0 0', fontSize: 13 }}>
                  {tempoModalExercise.name} (opuszczanie-pauza-ruch-pauza)
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setTempoModalExercise(null)}
                aria-label="Zamknij"
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {TEMPO_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`chip mono${tempoModalExercise.tempo === preset ? ' chip-active' : ''}`}
                    style={{ minHeight: 42 }}
                    onClick={() => applyTempo(preset)}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <div>
                <label className="field-label" htmlFor="custom-tempo-input">
                  Własne tempo
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    id="custom-tempo-input"
                    type="text"
                    className="input mono"
                    placeholder="np. 3-1-1-0"
                    value={customTempoInput}
                    onChange={(e) => setCustomTempoInput(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => applyTempo(customTempoInput)}
                  >
                    Zapisz
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cancel workout confirmation */}
      {confirmCancelOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Anulować trening?"
          onClick={() => setConfirmCancelOpen(false)}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Anulować trening?</h3>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setConfirmCancelOpen(false)}
                aria-label="Zamknij"
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <p className="muted-text" style={{ margin: 0, fontSize: 14 }}>
                Niezapisane serie z bieżącej sesji zostaną usunięte. Czy na pewno chcesz przerwać?
              </p>
            </div>
            <div className="modal-footer" style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ flex: 1 }}
                onClick={() => setConfirmCancelOpen(false)}
              >
                Wróć do treningu
              </button>
              <button
                type="button"
                className="btn btn-danger"
                style={{ flex: 1 }}
                onClick={() => {
                  setConfirmCancelOpen(false);
                  cancelActiveWorkout();
                }}
              >
                Anuluj sesję
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Remove exercise confirmation */}
      {exerciseToRemove && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Usunąć ćwiczenie?"
          onClick={() => setExerciseToRemove(null)}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Usunąć ćwiczenie?</h3>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setExerciseToRemove(null)}
                aria-label="Zamknij"
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <p className="muted-text" style={{ margin: 0, fontSize: 14 }}>
                Ćwiczenie <strong>{exerciseToRemove.name}</strong> ma już ukończone serie. Usunąć je z tej sesji?
              </p>
            </div>
            <div className="modal-footer" style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ flex: 1 }}
                onClick={() => setExerciseToRemove(null)}
              >
                Zostaw
              </button>
              <button
                type="button"
                className="btn btn-danger"
                style={{ flex: 1 }}
                onClick={() => {
                  removeExerciseFromActiveWorkout(exerciseToRemove.id);
                  setExerciseToRemove(null);
                }}
              >
                Usuń
              </button>
            </div>
          </div>
        </div>
      )}

      {renderSummaryModal()}
    </div>
  );
};

export default WorkoutView;
