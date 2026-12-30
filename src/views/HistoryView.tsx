import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  History as HistoryIcon,
  Share2,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatKg } from '../lib/progressionEngine';
import { formatWorkoutShareText } from '../lib/shareCodec';
import type { ProgressionAction, Workout } from '../types/workout';

function formatDurationShort(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return `${mins} min`;
}

function formatPolishDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('pl-PL', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('pl-PL', {
      day: '2-digit',
      month: '2-digit',
    });
  } catch {
    return '';
  }
}

function formatCompactVolume(kg: number): string {
  if (kg >= 10000) {
    return `${(kg / 1000).toFixed(1).replace('.', ',')} t`;
  }
  return formatKg(Math.round(kg));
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

export const HistoryView: React.FC = () => {
  const {
    workouts,
    deleteWorkout,
    getExerciseHistory,
    setActiveTab,
    showToast,
  } = useApp();

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [workoutToDelete, setWorkoutToDelete] = useState<Workout | null>(null);
  const [chartMetric, setChartMetric] = useState<'e1rm' | 'maxWeight'>('e1rm');

  const sortedWorkouts = useMemo(
    () =>
      [...workouts].sort(
        (a, b) => new Date(b.finishedAt).getTime() - new Date(a.finishedAt).getTime()
      ),
    [workouts]
  );

  const trainedExercises = useMemo(() => {
    const seen = new Map<string, string>();
    for (const w of sortedWorkouts) {
      for (const ex of w.exercises) {
        if (!seen.has(ex.exerciseId)) {
          seen.set(ex.exerciseId, ex.name);
        }
      }
    }
    return Array.from(seen.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pl'));
  }, [sortedWorkouts]);

  const [selectedExerciseId, setSelectedExerciseId] = useState<string>('');
  const activeExerciseId =
    selectedExerciseId && trainedExercises.some((e) => e.id === selectedExerciseId)
      ? selectedExerciseId
      : trainedExercises[0]?.id ?? '';

  const exerciseSeries = useMemo(() => {
    if (!activeExerciseId) return [];
    const hist = getExerciseHistory(activeExerciseId);
    return [...hist]
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
      .slice(-16);
  }, [activeExerciseId, getExerciseHistory]);

  const summaryStats = useMemo(() => {
    const totalVolume = workouts.reduce((sum, w) => sum + w.totalVolumeKg, 0);
    const totalDuration = workouts.reduce((sum, w) => sum + w.durationSeconds, 0);
    const avgDuration = workouts.length > 0 ? totalDuration / workouts.length : 0;
    return {
      count: workouts.length,
      totalVolume,
      avgMinutes: Math.round(avgDuration / 60),
    };
  }, [workouts]);

  const recentVolumeBars = useMemo(() => {
    return [...sortedWorkouts].slice(0, 12).reverse();
  }, [sortedWorkouts]);

  const handleShareWorkout = async (workout: Workout) => {
    const text = formatWorkoutShareText(workout);
    const copied = await copyTextSafe(text);
    if (copied) {
      showToast('Skopiowano podsumowanie treningu!', 'success');
    } else {
      showToast('Nie udało się skopiować tekstu.', 'error');
    }
  };

  if (workouts.length === 0) {
    return (
      <div className="empty-state card" style={{ padding: '40px 20px' }}>
        <HistoryIcon size={36} />
        <h1 style={{ margin: '6px 0 0', fontSize: 19, fontWeight: 800 }}>
          Brak ukończonych treningów
        </h1>
        <p className="muted-text" style={{ margin: 0, fontSize: 14, maxWidth: 320 }}>
          Po zakończeniu pierwszej sesji zobaczysz tutaj wykresy objętości, rekordy i automatyczny progres każdego ćwiczenia.
        </p>
        <button
          type="button"
          className="btn btn-primary"
          style={{ marginTop: 8 }}
          onClick={() => setActiveTab('workout')}
        >
          Przejdź do treningu
        </button>
      </div>
    );
  }

  // SVG bar chart geometry
  const barChartW = 360;
  const barChartH = 160;
  const barPadTop = 22;
  const barPadBottom = 26;
  const maxBarVolume = Math.max(1, ...recentVolumeBars.map((w) => w.totalVolumeKg));
  const barAreaH = barChartH - barPadTop - barPadBottom;
  const slotW = barChartW / Math.max(1, recentVolumeBars.length);
  const barW = Math.min(28, slotW * 0.62);

  // SVG line chart geometry
  const lineW = 360;
  const lineH = 165;
  const linePadX = 28;
  const linePadTop = 22;
  const linePadBottom = 26;
  const lineInnerW = lineW - linePadX * 2;
  const lineInnerH = lineH - linePadTop - linePadBottom;
  const values = exerciseSeries.map((pt) =>
    chartMetric === 'e1rm' ? pt.bestE1rm : pt.maxWeight
  );
  const minVal = values.length > 0 ? Math.min(...values) : 0;
  const maxVal = values.length > 0 ? Math.max(...values) : 1;
  const spanVal = maxVal - minVal < 1 ? 10 : maxVal - minVal;
  const yLow = Math.max(0, minVal - spanVal * 0.15);
  const yHigh = maxVal + spanVal * 0.15;
  const ySpan = Math.max(1, yHigh - yLow);

  const linePoints = exerciseSeries.map((pt, idx) => {
    const val = chartMetric === 'e1rm' ? pt.bestE1rm : pt.maxWeight;
    const x =
      exerciseSeries.length === 1
        ? lineW / 2
        : linePadX + (idx / (exerciseSeries.length - 1)) * lineInnerW;
    const y = linePadTop + (1 - (val - yLow) / ySpan) * lineInnerH;
    return { x, y, val, date: pt.date };
  });

  const polylineStr = linePoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaStr =
    linePoints.length >= 2
      ? `${linePoints[0].x.toFixed(1)},${(linePadTop + lineInnerH).toFixed(1)} ${polylineStr} ${linePoints[linePoints.length - 1].x.toFixed(1)},${(linePadTop + lineInnerH).toFixed(1)}`
      : '';

  const firstVal = values[0] ?? 0;
  const lastVal = values[values.length - 1] ?? 0;
  const deltaVal = Math.round((lastVal - firstVal) * 10) / 10;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <h1 className="section-title" style={{ margin: 0, fontSize: 20 }}>
        Historia i progres
      </h1>

      {/* 3-card stat grid */}
      <div className="stat-grid">
        <div className="stat-card">
          <span className="muted-text" style={{ fontSize: 12 }}>Treningi</span>
          <strong className="mono" style={{ fontSize: 22 }}>{summaryStats.count}</strong>
        </div>
        <div className="stat-card">
          <span className="muted-text" style={{ fontSize: 12 }}>Łączna objętość</span>
          <strong className="mono" style={{ fontSize: 19 }}>
            {formatCompactVolume(summaryStats.totalVolume)}
          </strong>
        </div>
        <div className="stat-card">
          <span className="muted-text" style={{ fontSize: 12 }}>Średni czas</span>
          <strong className="mono" style={{ fontSize: 22 }}>
            {summaryStats.avgMinutes} min
          </strong>
        </div>
      </div>

      {/* Volume bar chart */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
            Objętość ostatnich treningów
          </h2>
          <span className="muted-text mono" style={{ fontSize: 12 }}>
            maks. {formatCompactVolume(maxBarVolume)}
          </span>
        </div>

        <div className="chart-wrap" style={{ border: 'none', padding: 0, background: 'transparent' }}>
          <svg
            viewBox={`0 0 ${barChartW} ${barChartH}`}
            width="100%"
            height="160"
            role="img"
            aria-label="Wykres objętości ostatnich treningów"
            style={{ display: 'block', overflow: 'visible' }}
          >
            {[0, 0.5, 1].map((t) => {
              const y = barPadTop + (1 - t) * barAreaH;
              return (
                <line
                  key={t}
                  x1={0}
                  x2={barChartW}
                  y1={y}
                  y2={y}
                  stroke="var(--border)"
                  strokeDasharray={t === 0 ? undefined : '3 3'}
                />
              );
            })}
            {recentVolumeBars.map((w, idx) => {
              const ratio = w.totalVolumeKg / maxBarVolume;
              const h = Math.max(4, ratio * barAreaH);
              const x = idx * slotW + (slotW - barW) / 2;
              const y = barPadTop + barAreaH - h;
              const isLatest = idx === recentVolumeBars.length - 1;
              return (
                <g key={w.id}>
                  <rect
                    x={x}
                    y={y}
                    width={barW}
                    height={h}
                    rx={6}
                    fill={isLatest ? 'var(--primary)' : 'var(--primary-soft)'}
                    stroke={isLatest ? 'none' : 'var(--primary)'}
                    strokeOpacity={0.35}
                  />
                  {isLatest && (
                    <text
                      x={x + barW / 2}
                      y={y - 6}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="700"
                      fill="var(--ink)"
                      style={{ fontFamily: 'JetBrains Mono, monospace' }}
                    >
                      {Math.round(w.totalVolumeKg)}
                    </text>
                  )}
                  <text
                    x={x + barW / 2}
                    y={barChartH - 8}
                    textAnchor="middle"
                    fontSize="9"
                    fill="var(--ink-muted)"
                    style={{ fontFamily: 'JetBrains Mono, monospace' }}
                  >
                    {formatShortDate(w.finishedAt)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </section>

      {/* Exercise progress line chart */}
      {trainedExercises.length > 0 && (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
              Postęp ćwiczenia
            </h2>
            {exerciseSeries.length >= 2 && (
              <span className={deltaVal >= 0 ? 'badge badge-green mono' : 'badge badge-amber mono'}>
                {deltaVal >= 0 ? '+' : ''}
                {String(deltaVal).replace('.', ',')} kg
              </span>
            )}
          </div>

          <select
            className="select"
            aria-label="Wybierz ćwiczenie do wykresu"
            value={activeExerciseId}
            onChange={(e) => setSelectedExerciseId(e.target.value)}
          >
            {trainedExercises.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name}
              </option>
            ))}
          </select>

          <div className="tab-bar">
            <button
              type="button"
              className={`tab-pill${chartMetric === 'e1rm' ? ' tab-pill-active' : ''}`}
              onClick={() => setChartMetric('e1rm')}
            >
              Szac. 1RM
            </button>
            <button
              type="button"
              className={`tab-pill${chartMetric === 'maxWeight' ? ' tab-pill-active' : ''}`}
              onClick={() => setChartMetric('maxWeight')}
            >
              Maks. ciężar
            </button>
          </div>

          <div className="chart-wrap" style={{ border: 'none', padding: 0, background: 'transparent' }}>
            <svg
              viewBox={`0 0 ${lineW} ${lineH}`}
              width="100%"
              height="165"
              role="img"
              aria-label="Wykres postępu wybranego ćwiczenia"
              style={{ display: 'block', overflow: 'visible' }}
            >
              {[0, 0.5, 1].map((t) => {
                const y = linePadTop + (1 - t) * lineInnerH;
                const labelVal = Math.round((yLow + t * ySpan) * 10) / 10;
                return (
                  <g key={t}>
                    <line
                      x1={linePadX}
                      x2={lineW - linePadX}
                      y1={y}
                      y2={y}
                      stroke="var(--border)"
                      strokeDasharray={t === 0 ? undefined : '3 3'}
                    />
                    <text
                      x={2}
                      y={y + 3}
                      fontSize="9"
                      fill="var(--ink-muted)"
                      style={{ fontFamily: 'JetBrains Mono, monospace' }}
                    >
                      {labelVal}
                    </text>
                  </g>
                );
              })}

              {areaStr && (
                <polygon points={areaStr} fill="var(--primary)" fillOpacity="0.1" />
              )}

              {linePoints.length >= 2 && (
                <polyline
                  points={polylineStr}
                  fill="none"
                  stroke="var(--primary)"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              )}

              {linePoints.map((pt, idx) => (
                <g key={`${pt.date}-${idx}`}>
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={idx === linePoints.length - 1 ? 5 : 3.5}
                    fill="var(--surface)"
                    stroke="var(--primary)"
                    strokeWidth="2.5"
                  />
                  {(idx === 0 || idx === linePoints.length - 1) && (
                    <>
                      <text
                        x={pt.x}
                        y={pt.y - 9}
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight="700"
                        fill="var(--ink)"
                        style={{ fontFamily: 'JetBrains Mono, monospace' }}
                      >
                        {String(Math.round(pt.val * 10) / 10).replace('.', ',')}
                      </text>
                      <text
                        x={pt.x}
                        y={lineH - 8}
                        textAnchor="middle"
                        fontSize="9"
                        fill="var(--ink-muted)"
                        style={{ fontFamily: 'JetBrains Mono, monospace' }}
                      >
                        {formatShortDate(pt.date)}
                      </text>
                    </>
                  )}
                </g>
              ))}
            </svg>
          </div>
        </section>
      )}

      {/* Expandable workout log */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h2 className="section-title" style={{ margin: '4px 0 0' }}>
          Zapisane sesje ({sortedWorkouts.length})
        </h2>

        {sortedWorkouts.map((workout) => {
          const isExpanded = expandedId === workout.id;
          return (
            <article key={workout.id} className="card" style={{ padding: 14 }}>
              <button
                type="button"
                onClick={() => setExpandedId(isExpanded ? null : workout.id)}
                style={{
                  width: '100%',
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  textAlign: 'left',
                  cursor: 'pointer',
                  color: 'inherit',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="muted-text" style={{ fontSize: 12, textTransform: 'capitalize' }}>
                    {formatPolishDate(workout.finishedAt)}
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 16, marginTop: 2 }}>
                    {workout.routineName}
                  </div>
                  <div className="muted-text mono" style={{ fontSize: 12, marginTop: 4, display: 'flex', flexWrap: 'wrap', gap: '2px 10px' }}>
                    <span>{formatDurationShort(workout.durationSeconds)}</span>
                    <span>{formatKg(workout.totalVolumeKg)}</span>
                    <span>
                      {workout.totalSets}{' '}
                      {workout.totalSets === 1
                        ? 'seria'
                        : workout.totalSets % 10 >= 2 &&
                            workout.totalSets % 10 <= 4 &&
                            (workout.totalSets % 100 < 10 || workout.totalSets % 100 >= 20)
                          ? 'serie'
                          : 'serii'}
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                  {workout.personalRecords.length > 0 && (
                    <span className="badge badge-amber" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Trophy size={12} />
                      {workout.personalRecords.length} PR
                    </span>
                  )}
                  {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                </div>
              </button>

              {isExpanded && (
                <div
                  style={{
                    marginTop: 14,
                    paddingTop: 14,
                    borderTop: '1px solid var(--border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 14,
                  }}
                >
                  {workout.notes && (
                    <p className="muted-text" style={{ margin: 0, fontSize: 13 }}>
                      Notatka: {workout.notes}
                    </p>
                  )}

                  {workout.exercises.map((ex) => (
                    <div key={ex.id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 700, fontSize: 14 }}>{ex.name}</span>
                        {ex.nextPrescription && (
                          <span className={getActionBadgeClass(ex.nextPrescription.action)}>
                            Nast.: {ex.nextPrescription.deltaLabel}
                          </span>
                        )}
                      </div>

                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '44px 1fr 62px 48px 66px',
                          gap: 6,
                          fontSize: 11,
                          fontWeight: 700,
                          color: 'var(--ink-muted)',
                        }}
                      >
                        <span>SERIA</span>
                        <span>KG</span>
                        <span>POWT.</span>
                        <span>RIR</span>
                        <span>TEMPO</span>
                      </div>

                      {ex.sets
                        .filter((s) => s.completed)
                        .map((s, idx) => (
                          <div
                            key={s.id}
                            className="mono"
                            style={{
                              display: 'grid',
                              gridTemplateColumns: '44px 1fr 62px 48px 66px',
                              gap: 6,
                              fontSize: 13,
                              padding: '4px 0',
                              borderTop: '1px solid var(--border)',
                              alignItems: 'center',
                            }}
                          >
                            <span className={s.setType === 'warmup' ? 'badge badge-amber' : s.setType === 'drop' ? 'badge badge-blue' : 'muted-text'}>
                              {s.setType === 'warmup' ? 'R' : s.setType === 'drop' ? 'D' : idx + 1}
                            </span>
                            <span>{s.weightKg > 0 ? formatKg(s.weightKg) : 'Ciało'}</span>
                            <span>{s.reps}</span>
                            <span>{s.rir}</span>
                            <span className="muted-text">{s.tempo}</span>
                          </div>
                        ))}

                      {ex.nextPrescription?.reason && (
                        <div className="muted-text" style={{ fontSize: 12 }}>
                          {ex.nextPrescription.reason}
                        </div>
                      )}
                    </div>
                  ))}

                  <div style={{ display: 'flex', gap: 8, paddingTop: 4 }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ flex: 1 }}
                      onClick={() => handleShareWorkout(workout)}
                    >
                      <Share2 size={16} />
                      Udostępnij wynik
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-icon"
                      onClick={() => setWorkoutToDelete(workout)}
                      aria-label="Usuń trening"
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </section>

      {workoutToDelete && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Usunąć trening?"
          onClick={() => setWorkoutToDelete(null)}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Usunąć trening?</h3>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setWorkoutToDelete(null)}
                aria-label="Zamknij"
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <p className="muted-text" style={{ margin: 0, fontSize: 14 }}>
                Sesja <strong>{workoutToDelete.routineName}</strong> z dnia {formatPolishDate(workoutToDelete.finishedAt)} zostanie trwale usunięta z historii.
              </p>
            </div>
            <div className="modal-footer" style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ flex: 1 }}
                onClick={() => setWorkoutToDelete(null)}
              >
                Anuluj
              </button>
              <button
                type="button"
                className="btn btn-danger"
                style={{ flex: 1 }}
                onClick={() => {
                  deleteWorkout(workoutToDelete.id);
                  setWorkoutToDelete(null);
                  setExpandedId(null);
                  showToast('Usunięto trening z historii.', 'info');
                }}
              >
                Usuń
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default HistoryView;
