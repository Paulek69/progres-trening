import React, { useMemo, useState } from 'react';
import { ChevronRight, Plus, Search, TrendingUp, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MUSCLE_GROUPS, normalizePolishText } from '../data/exercises';
import { formatKg } from '../lib/progressionEngine';
import type {
  ExerciseDefinition,
  MuscleGroup,
  ProgressionAction,
} from '../types/workout';

function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('pl-PL', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
    });
  } catch {
    return '';
  }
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

export const ExercisesView: React.FC = () => {
  const {
    allExercises,
    nextPlan,
    addCustomExercise,
    getExerciseHistory,
    showToast,
  } = useApp();

  const [query, setQuery] = useState('');
  const [selectedGroup, setSelectedGroup] = useState<MuscleGroup | 'Wszystkie'>('Wszystkie');
  const [detailExercise, setDetailExercise] = useState<ExerciseDefinition | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  // Create form state
  const [name, setName] = useState('');
  const [muscleGroup, setMuscleGroup] = useState<MuscleGroup>('Klatka');
  const [equipment, setEquipment] = useState('Hantle');
  const [repMin, setRepMin] = useState(8);
  const [repMax, setRepMax] = useState(12);
  const [rir, setRir] = useState(2);
  const [tempo, setTempo] = useState('3-1-1-0');
  const [weightStep, setWeightStep] = useState(2.5);
  const [restSeconds, setRestSeconds] = useState(90);
  const [aliasesText, setAliasesText] = useState('');
  const [formError, setFormError] = useState('');

  const filteredExercises = useMemo(() => {
    const normQuery = normalizePolishText(query);
    return allExercises.filter((ex) => {
      if (selectedGroup !== 'Wszystkie' && ex.muscleGroup !== selectedGroup) {
        return false;
      }
      if (!normQuery) return true;
      const haystack = [ex.name, ex.equipment, ex.muscleGroup, ...ex.aliases]
        .map(normalizePolishText)
        .join(' ');
      return haystack.includes(normQuery);
    });
  }, [allExercises, query, selectedGroup]);

  const detailHistory = useMemo(() => {
    if (!detailExercise) return [];
    return [...getExerciseHistory(detailExercise.id)].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
  }, [detailExercise, getExerciseHistory]);

  const detailStats = useMemo(() => {
    if (detailHistory.length === 0) {
      return { bestE1rm: 0, maxWeight: 0, sessions: 0 };
    }
    return {
      bestE1rm: Math.max(...detailHistory.map((h) => h.bestE1rm)),
      maxWeight: Math.max(...detailHistory.map((h) => h.maxWeight)),
      sessions: detailHistory.length,
    };
  }, [detailHistory]);

  const latestRecommendation = useMemo(() => {
    if (!detailExercise) return null;
    const fromWorkout = detailHistory.find((h) => h.exercise.nextPrescription)?.exercise.nextPrescription;
    if (fromWorkout) return fromWorkout;
    const fromNext = nextPlan?.exercises.find((e) => e.exerciseId === detailExercise.id);
    if (fromNext) {
      return {
        action: fromNext.action,
        targetWeightKg: fromNext.targetWeightKg,
        targetReps: fromNext.targetReps,
        targetRir: fromNext.targetRir,
        tempo: fromNext.tempo,
        deltaLabel: fromNext.deltaLabel,
        reason: fromNext.reason,
      };
    }
    return null;
  }, [detailExercise, detailHistory, nextPlan]);

  const resetCreateForm = () => {
    setName('');
    setMuscleGroup('Klatka');
    setEquipment('Hantle');
    setRepMin(8);
    setRepMax(12);
    setRir(2);
    setTempo('3-1-1-0');
    setWeightStep(2.5);
    setRestSeconds(90);
    setAliasesText('');
    setFormError('');
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setFormError('Wpisz nazwę ćwiczenia.');
      return;
    }
    const min = Math.max(1, Math.min(50, Math.round(repMin)));
    const max = Math.max(min, Math.min(60, Math.round(repMax)));
    const aliases = aliasesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    addCustomExercise({
      name: trimmed,
      muscleGroup,
      equipment: equipment.trim() || 'Własne',
      defaultRepMin: min,
      defaultRepMax: max,
      defaultRir: Math.max(0, Math.min(5, Math.round(rir))),
      defaultTempo: tempo.trim() || '2-0-1-0',
      weightStepKg: weightStep > 0 ? weightStep : 2.5,
      defaultRestSeconds: Math.max(15, Math.min(600, Math.round(restSeconds))),
      aliases,
    });
    showToast(`Dodano ćwiczenie: ${trimmed}`, 'success');
    resetCreateForm();
    setCreateOpen(false);
  };

  // Trend chart for exercise detail modal
  const trendChrono = [...detailHistory].reverse().slice(-12);
  const svgW = 320;
  const svgH = 140;
  const padX = 28;
  const padTop = 20;
  const padBottom = 22;
  const innerW = svgW - padX * 2;
  const innerH = svgH - padTop - padBottom;
  const vals = trendChrono.map((p) => p.bestE1rm);
  const minV = vals.length ? Math.min(...vals) : 0;
  const maxV = vals.length ? Math.max(...vals) : 1;
  const span = maxV - minV < 1 ? 10 : maxV - minV;
  const yLow = Math.max(0, minV - span * 0.15);
  const yHigh = maxV + span * 0.15;
  const ySpan = Math.max(1, yHigh - yLow);
  const points = trendChrono.map((p, idx) => ({
    x: trendChrono.length === 1 ? svgW / 2 : padX + (idx / (trendChrono.length - 1)) * innerW,
    y: padTop + (1 - (p.bestE1rm - yLow) / ySpan) * innerH,
    val: p.bestE1rm,
    date: p.date,
  }));
  const poly = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <h1 className="section-title" style={{ margin: 0, fontSize: 20 }}>
          Baza ćwiczeń
        </h1>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            resetCreateForm();
            setCreateOpen(true);
          }}
        >
          <Plus size={17} />
          Nowe ćwiczenie
        </button>
      </div>

      {/* Search */}
      <div style={{ position: 'relative' }}>
        <Search
          size={18}
          color="var(--ink-muted)"
          style={{
            position: 'absolute',
            left: 14,
            top: '50%',
            transform: 'translateY(-50%)',
            pointerEvents: 'none',
          }}
        />
        <input
          type="search"
          className="input"
          style={{ paddingLeft: 42 }}
          placeholder="Szukaj ćwiczenia lub sprzętu..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {/* Muscle group filter chips */}
      <div className="chip-row">
        <button
          type="button"
          className={`chip${selectedGroup === 'Wszystkie' ? ' chip-active' : ''}`}
          style={{ flexShrink: 0 }}
          onClick={() => setSelectedGroup('Wszystkie')}
        >
          Wszystkie ({allExercises.length})
        </button>
        {MUSCLE_GROUPS.map((group) => (
          <button
            key={group}
            type="button"
            className={`chip${selectedGroup === group ? ' chip-active' : ''}`}
            style={{ flexShrink: 0 }}
            onClick={() => setSelectedGroup(group)}
          >
            {group}
          </button>
        ))}
      </div>

      {/* Exercise list */}
      {filteredExercises.length === 0 ? (
        <div className="empty-state card">
          <p style={{ margin: 0, fontWeight: 600 }}>Nie znaleziono ćwiczeń</p>
          <p className="muted-text" style={{ margin: 0, fontSize: 13 }}>
            Spróbuj innej frazy lub dodaj własne ćwiczenie.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {filteredExercises.map((ex) => (
            <button
              key={ex.id}
              type="button"
              className="card"
              onClick={() => setDetailExercise(ex)}
              style={{
                width: '100%',
                textAlign: 'left',
                cursor: 'pointer',
                color: 'inherit',
                padding: 14,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 700, fontSize: 15 }}>{ex.name}</span>
                  {ex.isCustom && <span className="badge badge-blue">Własne</span>}
                </div>
                <div className="muted-text" style={{ fontSize: 12, marginTop: 4, lineHeight: 1.45 }}>
                  <span>{ex.muscleGroup} · {ex.equipment}</span>
                  <div className="mono" style={{ marginTop: 2 }}>
                    {ex.defaultRepMin}–{ex.defaultRepMax} powt. · RIR {ex.defaultRir} · {ex.defaultTempo}
                  </div>
                </div>
              </div>
              <ChevronRight size={18} color="var(--ink-muted)" style={{ flexShrink: 0 }} />
            </button>
          ))}
        </div>
      )}

      {/* Exercise detail modal */}
      {detailExercise && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={detailExercise.name}
          onClick={() => setDetailExercise(null)}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
                    {detailExercise.name}
                  </h2>
                  {detailExercise.isCustom && <span className="badge badge-blue">Własne</span>}
                </div>
                <p className="muted-text" style={{ margin: '2px 0 0', fontSize: 13 }}>
                  {detailExercise.muscleGroup} · {detailExercise.equipment}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setDetailExercise(null)}
                aria-label="Zamknij"
              >
                <X size={20} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="stat-grid">
                <div className="stat-card">
                  <span className="muted-text" style={{ fontSize: 11 }}>Najlepsze e1RM</span>
                  <strong className="mono" style={{ fontSize: 17 }}>
                    {detailStats.bestE1rm > 0 ? formatKg(detailStats.bestE1rm) : '—'}
                  </strong>
                </div>
                <div className="stat-card">
                  <span className="muted-text" style={{ fontSize: 11 }}>Maks. ciężar</span>
                  <strong className="mono" style={{ fontSize: 17 }}>
                    {detailStats.maxWeight > 0 ? formatKg(detailStats.maxWeight) : '—'}
                  </strong>
                </div>
                <div className="stat-card">
                  <span className="muted-text" style={{ fontSize: 11 }}>Sesje</span>
                  <strong className="mono" style={{ fontSize: 17 }}>
                    {detailStats.sessions}
                  </strong>
                </div>
              </div>

              <div className="card-subtle muted-text" style={{ fontSize: 13, display: 'flex', flexWrap: 'wrap', gap: '4px 12px' }}>
                <span>Zakres: <strong className="mono" style={{ color: 'var(--ink)' }}>{detailExercise.defaultRepMin}-{detailExercise.defaultRepMax} powt.</strong></span>
                <span>RIR: <strong className="mono" style={{ color: 'var(--ink)' }}>{detailExercise.defaultRir}</strong></span>
                <span>Tempo: <strong className="mono" style={{ color: 'var(--ink)' }}>{detailExercise.defaultTempo}</strong></span>
                <span>Krok: <strong className="mono" style={{ color: 'var(--ink)' }}>+{String(detailExercise.weightStepKg).replace('.', ',')} kg</strong></span>
              </div>

              {latestRecommendation && (
                <div className="card-subtle" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontWeight: 700, fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <TrendingUp size={15} color="var(--primary)" />
                      Zalecenie na następny raz
                    </span>
                    <span className={getActionBadgeClass(latestRecommendation.action)}>
                      {latestRecommendation.deltaLabel}
                    </span>
                  </div>
                  <div className="mono" style={{ fontSize: 13, fontWeight: 600 }}>
                    {latestRecommendation.targetWeightKg > 0 ? formatKg(latestRecommendation.targetWeightKg) : 'Ciało'} × {latestRecommendation.targetReps} @ RIR {latestRecommendation.targetRir} · tempo {latestRecommendation.tempo}
                  </div>
                  {latestRecommendation.reason && (
                    <p className="muted-text" style={{ margin: 0, fontSize: 12 }}>
                      {latestRecommendation.reason}
                    </p>
                  )}
                </div>
              )}

              {points.length >= 1 && (
                <div className="chart-wrap">
                  <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
                    Trend e1RM (kg)
                  </div>
                  <svg
                    viewBox={`0 0 ${svgW} ${svgH}`}
                    width="100%"
                    height="140"
                    role="img"
                    aria-label="Trend szacowanego 1RM"
                    style={{ display: 'block', overflow: 'visible' }}
                  >
                    {[0, 0.5, 1].map((t) => {
                      const y = padTop + (1 - t) * innerH;
                      const lbl = Math.round((yLow + t * ySpan) * 10) / 10;
                      return (
                        <g key={t}>
                          <line
                            x1={padX}
                            x2={svgW - padX}
                            y1={y}
                            y2={y}
                            stroke="var(--border)"
                            strokeDasharray={t === 0 ? undefined : '3 3'}
                          />
                          <text x={2} y={y + 3} fontSize="9" fill="var(--ink-muted)" style={{ fontFamily: 'JetBrains Mono, monospace' }}>
                            {lbl}
                          </text>
                        </g>
                      );
                    })}
                    {points.length >= 2 && (
                      <polyline
                        points={poly}
                        fill="none"
                        stroke="var(--primary)"
                        strokeWidth="2.5"
                        strokeLinejoin="round"
                      />
                    )}
                    {points.map((pt, idx) => (
                      <g key={`${pt.date}-${idx}`}>
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={idx === points.length - 1 ? 5 : 3.5}
                          fill="var(--surface)"
                          stroke="var(--primary)"
                          strokeWidth="2.5"
                        />
                        {(idx === 0 || idx === points.length - 1) && (
                          <text
                            x={pt.x}
                            y={svgH - 6}
                            textAnchor="middle"
                            fontSize="9"
                            fill="var(--ink-muted)"
                            style={{ fontFamily: 'JetBrains Mono, monospace' }}
                          >
                            {formatShortDate(pt.date)}
                          </text>
                        )}
                      </g>
                    ))}
                  </svg>
                </div>
              )}

              {detailHistory.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>
                    Ostatnie wykonania
                  </h3>
                  {detailHistory.slice(0, 6).map((entry) => {
                    const completed = entry.exercise.sets.filter((s) => s.completed && s.setType !== 'warmup');
                    return (
                      <div key={entry.workoutId} className="card-subtle" style={{ padding: 10 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                          <strong>{entry.routineName}</strong>
                          <span className="muted-text mono">{formatShortDate(entry.date)}</span>
                        </div>
                        <div className="mono muted-text" style={{ fontSize: 12, marginTop: 4, display: 'flex', flexWrap: 'wrap', gap: '2px 10px' }}>
                          {completed.map((s) => (
                            <span key={s.id}>
                              {s.weightKg > 0 ? formatKg(s.weightKg).replace(' kg', '') : 'Ciało'}×{s.reps} (RIR {s.rir})
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="muted-text" style={{ margin: 0, fontSize: 13, textAlign: 'center' }}>
                  Nie ma jeszcze zapisanych serii tego ćwiczenia.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create custom exercise modal */}
      {createOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Dodaj własne ćwiczenie"
        >
          <form className="modal-sheet" onSubmit={handleCreateSubmit}>
            <div className="modal-header">
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Nowe ćwiczenie</h2>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setCreateOpen(false)}
                aria-label="Zamknij"
              >
                <X size={20} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label className="field-label" htmlFor="ex-name">Nazwa ćwiczenia</label>
                <input
                  id="ex-name"
                  type="text"
                  className="input"
                  placeholder="np. Odwodzenie nogi na wyciągu"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (formError) setFormError('');
                  }}
                />
              </div>

              <div className="split-2">
                <div>
                  <label className="field-label" htmlFor="ex-muscle">Partia mięśniowa</label>
                  <select
                    id="ex-muscle"
                    className="select"
                    value={muscleGroup}
                    onChange={(e) => setMuscleGroup(e.target.value as MuscleGroup)}
                  >
                    {MUSCLE_GROUPS.map((g) => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="field-label" htmlFor="ex-equip">Sprzęt</label>
                  <input
                    id="ex-equip"
                    type="text"
                    className="input"
                    placeholder="np. Wyciąg, Hantle"
                    value={equipment}
                    onChange={(e) => setEquipment(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                <div>
                  <label className="field-label" htmlFor="ex-rep-min">Powt. min</label>
                  <input
                    id="ex-rep-min"
                    type="number"
                    min="1"
                    max="50"
                    className="input mono"
                    value={repMin}
                    onChange={(e) => setRepMin(Number(e.target.value) || 1)}
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor="ex-rep-max">Powt. max</label>
                  <input
                    id="ex-rep-max"
                    type="number"
                    min="1"
                    max="60"
                    className="input mono"
                    value={repMax}
                    onChange={(e) => setRepMax(Number(e.target.value) || 1)}
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor="ex-rir">RIR</label>
                  <input
                    id="ex-rir"
                    type="number"
                    min="0"
                    max="5"
                    className="input mono"
                    value={rir}
                    onChange={(e) => setRir(Math.max(0, Math.min(5, Number(e.target.value) || 0)))}
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor="ex-tempo">Tempo</label>
                  <input
                    id="ex-tempo"
                    type="text"
                    className="input mono"
                    value={tempo}
                    onChange={(e) => setTempo(e.target.value)}
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor="ex-step">Krok (kg)</label>
                  <input
                    id="ex-step"
                    type="number"
                    min="0.5"
                    step="0.5"
                    className="input mono"
                    value={weightStep}
                    onChange={(e) => setWeightStep(Number(e.target.value) || 2.5)}
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor="ex-rest">Przerwa (s)</label>
                  <input
                    id="ex-rest"
                    type="number"
                    min="15"
                    step="15"
                    className="input mono"
                    value={restSeconds}
                    onChange={(e) => setRestSeconds(Number(e.target.value) || 60)}
                  />
                </div>
              </div>

              <div>
                <label className="field-label" htmlFor="ex-aliases">
                  Synonimy głosowe (po przecinku)
                </label>
                <input
                  id="ex-aliases"
                  type="text"
                  className="input"
                  placeholder="np. odwodzenie, wyciąg na pośladek"
                  value={aliasesText}
                  onChange={(e) => setAliasesText(e.target.value)}
                />
              </div>

              {formError && (
                <div className="badge badge-red" style={{ alignSelf: 'flex-start', padding: '8px 12px' }}>
                  {formError}
                </div>
              )}
            </div>

            <div className="modal-footer" style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ flex: 1 }}
                onClick={() => setCreateOpen(false)}
              >
                Anuluj
              </button>
              <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>
                Dodaj ćwiczenie
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default ExercisesView;
