import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Share2,
  Sparkles,
  Trash2,
  Trophy,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatKg } from '../lib/progressionEngine';
import { formatWorkoutShareText } from '../lib/shareCodec';

function formatPolishDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('pl-PL', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(date);
}

function formatDurationShort(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h} h ${m} min` : `${h} h`;
  }
  return `${mins} min`;
}

function formatPct(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  const formatted = rounded.toFixed(1).replace('.', ',').replace(',0', '');
  return rounded > 0 ? `+${formatted}%` : `${formatted}%`;
}

function formatSetsPl(count: number): string {
  if (count === 1) return '1 seria';
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) {
    return `${count} serie`;
  }
  return `${count} serii`;
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback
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
    activeProfile,
    workouts,
    aiReport,
    progressSnapshots,
    deleteWorkout,
    showToast,
  } = useApp();

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const sortedWorkouts = useMemo(
    () => [...workouts].sort((a, b) => Date.parse(b.finishedAt) - Date.parse(a.finishedAt)),
    [workouts],
  );

  const totalVolume = useMemo(
    () => workouts.reduce((sum, w) => sum + w.totalVolumeKg, 0),
    [workouts],
  );

  const handleCopy = async (text: string) => {
    const ok = await copyTextSafe(text);
    showToast(ok ? 'Skopiowano podsumowanie!' : 'Błąd kopiowania.', ok ? 'success' : 'error');
  };

  const strengthText =
    aiReport.totalWorkouts === 0
      ? 'Start'
      : aiReport.strengthChangePercent === 0
        ? 'Baza'
        : formatPct(aiReport.strengthChangePercent);

  const trendBannerStyle: React.CSSProperties =
    aiReport.trend === 'rising'
      ? { backgroundColor: 'var(--success-soft)', border: '1.5px solid var(--success)', color: 'var(--ink)' }
      : aiReport.trend === 'fatigue'
        ? { backgroundColor: 'var(--target-bg)', border: '1.5px solid var(--target-border)', color: 'var(--ink)' }
        : { backgroundColor: 'var(--primary-soft)', border: '1.5px solid var(--primary)', color: 'var(--ink)' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>
        Progres i AI · {activeProfile.name}
      </h1>

      {/* AI Status Banner */}
      <section
        style={{
          ...trendBannerStyle,
          borderRadius: 18,
          padding: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 800, fontSize: 14 }}>
            <Sparkles size={16} color="var(--primary)" />
            Ocena AI
          </span>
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

        <div style={{ fontSize: 17, fontWeight: 800, lineHeight: 1.25 }}>
          {aiReport.headline}
        </div>

        <ul className="ai-bullet-list">
          {aiReport.insights.map((line, idx) => (
            <li key={idx}>{line}</li>
          ))}
        </ul>
      </section>

      {/* Colorful KPI tiles */}
      <div className="kpi-strip">
        <div className="kpi-tile kpi-tile-blue">
          <span className="kpi-label">Treningi</span>
          <span className="kpi-val">
            {aiReport.totalWorkouts}/{aiReport.planTargetWorkouts}
          </span>
        </div>
        <div
          className={`kpi-tile ${
            aiReport.trend === 'fatigue'
              ? 'kpi-tile-red'
              : aiReport.trend === 'rising'
                ? 'kpi-tile-green'
                : 'kpi-tile-blue'
          }`}
        >
          <span className="kpi-label">Siła AI</span>
          <span className="kpi-val">{strengthText}</span>
        </div>
        <div className="kpi-tile kpi-tile-amber">
          <span className="kpi-label">Łącznie kg</span>
          <span className="kpi-val" style={{ fontSize: '0.95rem' }}>
            {totalVolume >= 1000
              ? `${(totalVolume / 1000).toFixed(1).replace('.', ',')} t`
              : `${Math.round(totalVolume)} kg`}
          </span>
        </div>
      </div>

      {/* Exercise progress bars */}
      {aiReport.topExercises.length > 0 && (
        <section className="ai-dashboard-card">
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>
            Progres w ćwiczeniach
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
            {aiReport.topExercises.map((ex) => {
              const widthPct = Math.max(18, Math.min(100, 50 + ex.deltaPercent * 4));
              const fill =
                ex.deltaPercent > 0.5
                  ? 'var(--success)'
                  : ex.deltaPercent < -1
                    ? 'var(--danger)'
                    : 'var(--primary)';
              return (
                <div key={ex.exerciseId} className="progress-bar-row">
                  <div className="progress-bar-top">
                    <span style={{ fontWeight: 700, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {ex.name}
                    </span>
                    <span className="mono" style={{ fontWeight: 800, color: fill, flexShrink: 0, fontSize: 12 }}>
                      {ex.latestBestWeightKg > 0 ? formatKg(ex.latestBestWeightKg) : `${ex.latestBestReps}×`} · {ex.statusLabel}
                    </span>
                  </div>
                  <div className="progress-bar-track">
                    <div
                      className="progress-bar-fill"
                      style={{ width: `${widthPct}%`, backgroundColor: fill }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Saved AI Progress Snapshots Timeline */}
      {progressSnapshots.length > 0 && (
        <section className="ai-dashboard-card">
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>
            Historia ocen AI
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {progressSnapshots.slice(0, 6).map((snap) => (
              <div
                key={snap.id}
                className="card-subtle"
                style={{ padding: 11, display: 'flex', flexDirection: 'column', gap: 4 }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontWeight: 700, fontSize: 13 }}>{snap.routineName}</span>
                  <span className="muted-text mono" style={{ fontSize: 11 }}>
                    {formatPolishDate(snap.createdAt)}
                  </span>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                  {snap.headline}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Expandable workout history */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>
          Zapisane treningi ({sortedWorkouts.length})
        </h2>

        {sortedWorkouts.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: 24 }}>
            <p className="muted-text" style={{ margin: 0, fontSize: 14 }}>
              Brak zapisanych treningów. Ukończ pierwszy trening w zakładce <strong>Trening</strong>.
            </p>
          </div>
        ) : (
          sortedWorkouts.map((workout) => {
            const expanded = expandedId === workout.id;
            return (
              <article key={workout.id} className="card" style={{ padding: 14 }}>
                <button
                  type="button"
                  onClick={() => setExpandedId(expanded ? null : workout.id)}
                  style={{
                    width: '100%',
                    border: 'none',
                    background: 'transparent',
                    padding: 0,
                    cursor: 'pointer',
                    textAlign: 'left',
                    color: 'inherit',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div className="muted-text" style={{ fontSize: 12, textTransform: 'capitalize' }}>
                      {formatPolishDate(workout.finishedAt)}
                    </div>
                    <div style={{ fontWeight: 800, fontSize: 15, marginTop: 2 }}>
                      {workout.routineName}
                    </div>
                    <div className="muted-text mono" style={{ fontSize: 12, marginTop: 4, display: 'flex', flexWrap: 'wrap', gap: '2px 10px' }}>
                      <span>{formatDurationShort(workout.durationSeconds)}</span>
                      <span>{formatKg(workout.totalVolumeKg)}</span>
                      <span>{formatSetsPl(workout.totalSets)}</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    {workout.personalRecords.length > 0 && (
                      <span className="badge badge-amber" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Trophy size={12} />
                        {workout.personalRecords.length} PR
                      </span>
                    )}
                    {expanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                  </div>
                </button>

                {expanded && (
                  <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {workout.exercises.map((ex) => (
                      <div key={ex.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <strong style={{ fontSize: 13.5 }}>{ex.name}</strong>
                          {ex.nextPrescription && (
                            <span className="target-red-chip" style={{ fontSize: 11, padding: '3px 7px' }}>
                              Nast.: {ex.nextPrescription.deltaLabel}
                            </span>
                          )}
                        </div>
                        <div className="muted-text mono" style={{ fontSize: 12, display: 'flex', flexWrap: 'wrap', gap: '2px 8px' }}>
                          {ex.sets
                            .filter((s) => s.completed)
                            .map((s) => (
                              <span key={s.id}>
                                {s.weightKg > 0 ? `${formatKg(s.weightKg).replace(' kg', '')}×${s.reps}` : `${s.reps}×`} (RIR {s.rir})
                              </span>
                            ))}
                        </div>
                      </div>
                    ))}

                    <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ flex: 1 }}
                        onClick={() => handleCopy(formatWorkoutShareText(workout))}
                      >
                        <Share2 size={15} />
                        Kopiuj wynik
                      </button>
                      {confirmDeleteId === workout.id ? (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => {
                            deleteWorkout(workout.id);
                            setConfirmDeleteId(null);
                            setExpandedId(null);
                          }}
                        >
                          Potwierdź
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ color: 'var(--danger)' }}
                          onClick={() => setConfirmDeleteId(workout.id)}
                          aria-label="Usuń trening"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </section>
    </div>
  );
};

export default HistoryView;
