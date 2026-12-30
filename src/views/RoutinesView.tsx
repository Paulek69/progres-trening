import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ClipboardList,
  Edit3,
  Play,
  Plus,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { STARTER_SPLITS } from '../data/exercises';
import { ExercisePickerModal } from '../components/ExercisePickerModal';
import type { ExerciseDefinition, Routine, RoutineExercise } from '../types/workout';

interface RoutinesViewProps {
  onOpenShare: (routineId?: string) => void;
}

interface EditorDraft {
  id?: string;
  name: string;
  splitGroup: string;
  orderIndex: number;
  notes: string;
  exercises: RoutineExercise[];
}

const WEIGHT_STEP_OPTIONS = [0.5, 1, 1.25, 2.5, 5];

function estimateDurationMinutes(routine: Routine): number {
  let seconds = 0;
  for (const ex of routine.exercises) {
    seconds += ex.targetSets * (40 + ex.restSeconds);
  }
  return Math.max(10, Math.round(seconds / 60));
}

export const RoutinesView: React.FC<RoutinesViewProps> = ({ onOpenShare }) => {
  const {
    routines,
    nextPlan,
    installStarterSplit,
    saveRoutine,
    deleteRoutine,
    startWorkoutFromRoutine,
    showToast,
  } = useApp();

  const [editor, setEditor] = useState<EditorDraft | null>(null);
  const [editorError, setEditorError] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [routineToDelete, setRoutineToDelete] = useState<Routine | null>(null);

  const sortedRoutines = useMemo(
    () => [...routines].sort((a, b) => a.orderIndex - b.orderIndex),
    [routines]
  );

  const openNewRoutine = () => {
    setEditorError('');
    setEditor({
      name: '',
      splitGroup: 'Własny',
      orderIndex: routines.length,
      notes: '',
      exercises: [],
    });
  };

  const openEditRoutine = (routine: Routine) => {
    setEditorError('');
    setEditor({
      id: routine.id,
      name: routine.name,
      splitGroup: routine.splitGroup,
      orderIndex: routine.orderIndex,
      notes: routine.notes,
      exercises: routine.exercises.map((ex) => ({ ...ex })),
    });
  };

  const handleAddExercise = (exercise: ExerciseDefinition) => {
    setEditor((prev) => {
      if (!prev) return prev;
      const newEntry: RoutineExercise = {
        exerciseId: exercise.id,
        name: exercise.name,
        muscleGroup: exercise.muscleGroup,
        targetSets: 3,
        repRangeMin: exercise.defaultRepMin,
        repRangeMax: exercise.defaultRepMax,
        targetRir: exercise.defaultRir,
        tempo: exercise.defaultTempo,
        weightStepKg: exercise.weightStepKg,
        restSeconds: exercise.defaultRestSeconds,
      };
      return { ...prev, exercises: [...prev.exercises, newEntry] };
    });
    setPickerOpen(false);
  };

  const updateExerciseField = <K extends keyof RoutineExercise>(
    index: number,
    key: K,
    value: RoutineExercise[K]
  ) => {
    setEditor((prev) => {
      if (!prev) return prev;
      const updated = prev.exercises.map((ex, i) =>
        i === index ? { ...ex, [key]: value } : ex
      );
      return { ...prev, exercises: updated };
    });
  };

  const moveExercise = (index: number, delta: -1 | 1) => {
    setEditor((prev) => {
      if (!prev) return prev;
      const target = index + delta;
      if (target < 0 || target >= prev.exercises.length) return prev;
      const next = [...prev.exercises];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return { ...prev, exercises: next };
    });
  };

  const removeExercise = (index: number) => {
    setEditor((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        exercises: prev.exercises.filter((_, i) => i !== index),
      };
    });
  };

  const handleSave = () => {
    if (!editor) return;
    const trimmedName = editor.name.trim();
    if (!trimmedName) {
      setEditorError('Podaj nazwę planu treningowego.');
      return;
    }
    if (editor.exercises.length === 0) {
      setEditorError('Dodaj przynajmniej jedno ćwiczenie do planu.');
      return;
    }

    const sanitizedExercises = editor.exercises.map((ex) => {
      const min = Math.max(1, Math.min(50, Math.round(ex.repRangeMin)));
      const max = Math.max(min, Math.min(60, Math.round(ex.repRangeMax)));
      return {
        ...ex,
        targetSets: Math.max(1, Math.min(12, Math.round(ex.targetSets))),
        repRangeMin: min,
        repRangeMax: max,
        targetRir: Math.max(0, Math.min(5, Math.round(ex.targetRir))),
        tempo: ex.tempo.trim() || '2-0-1-0',
        weightStepKg: ex.weightStepKg > 0 ? ex.weightStepKg : 2.5,
        restSeconds: Math.max(15, Math.min(600, Math.round(ex.restSeconds))),
      };
    });

    saveRoutine({
      id: editor.id,
      name: trimmedName,
      splitGroup: editor.splitGroup.trim() || 'Własny',
      orderIndex: Math.max(0, Math.round(editor.orderIndex)),
      notes: editor.notes.trim(),
      exercises: sanitizedExercises,
    });
    showToast(editor.id ? 'Zapisano zmiany w planie.' : 'Utworzono nowy plan.', 'success');
    setEditor(null);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <h1 className="section-title" style={{ margin: 0, fontSize: 20 }}>
          Twoje plany
        </h1>
        <button type="button" className="btn btn-primary" onClick={openNewRoutine}>
          <Plus size={17} />
          Nowy plan
        </button>
      </div>

      {sortedRoutines.length === 0 ? (
        <div className="empty-state card">
          <ClipboardList size={30} />
          <p style={{ margin: 0, fontWeight: 700 }}>Nie masz jeszcze żadnego planu</p>
          <p className="muted-text" style={{ margin: 0, fontSize: 13 }}>
            Utwórz własny dzień treningowy albo wgraj jeden z gotowych zestawów poniżej.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {sortedRoutines.map((routine) => {
            const totalSets = routine.exercises.reduce((acc, ex) => acc + ex.targetSets, 0);
            const estMinutes = estimateDurationMinutes(routine);
            const isNext = nextPlan?.routineId === routine.id;
            const preview = routine.exercises.slice(0, 4);
            const remaining = routine.exercises.length - preview.length;

            return (
              <article key={routine.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>{routine.name}</h2>
                      {isNext && <span className="badge badge-blue">Następny</span>}
                      {routine.splitGroup && (
                        <span className="badge badge-neutral">{routine.splitGroup}</span>
                      )}
                    </div>
                    <div className="muted-text mono" style={{ fontSize: 12, marginTop: 4 }}>
                      {routine.exercises.length} ćw. · {totalSets} serii · ok. {estMinutes} min
                    </div>
                  </div>
                </div>

                {routine.notes && (
                  <p className="muted-text" style={{ margin: 0, fontSize: 13 }}>
                    {routine.notes}
                  </p>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {preview.map((ex, idx) => (
                    <div
                      key={`${routine.id}-${ex.exerciseId}-${idx}`}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 13,
                        gap: 8,
                      }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {ex.name}
                      </span>
                      <span className="muted-text mono" style={{ flexShrink: 0 }}>
                        {ex.targetSets}×{ex.repRangeMin}-{ex.repRangeMax}
                      </span>
                    </div>
                  ))}
                  {remaining > 0 && (
                    <div className="muted-text" style={{ fontSize: 12 }}>
                      + {remaining} {remaining === 1 ? 'kolejne ćwiczenie' : 'kolejnych ćwiczeń'}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', paddingTop: 4 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ flex: '1 1 110px' }}
                    onClick={() => startWorkoutFromRoutine(routine.id, isNext)}
                  >
                    <Play size={16} />
                    Start
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => openEditRoutine(routine)}
                  >
                    <Edit3 size={16} />
                    Edytuj
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    onClick={() => onOpenShare(routine.id)}
                    aria-label={`Udostępnij plan ${routine.name}`}
                    title="Udostępnij"
                  >
                    <Share2 size={18} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    onClick={() => setRoutineToDelete(routine)}
                    aria-label={`Usuń plan ${routine.name}`}
                    title="Usuń"
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Ready starter splits */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 className="section-title" style={{ margin: '6px 0 0' }}>
          Gotowe plany startowe
        </h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {STARTER_SPLITS.map((split) => (
            <div key={split.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{split.name}</h3>
                    {split.audienceTag && (
                      <span className="badge badge-amber">{split.audienceTag}</span>
                    )}
                  </div>
                  <p className="muted-text" style={{ margin: '4px 0 0', fontSize: 13 }}>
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
                    {r.name}
                  </span>
                ))}
              </div>

              <button
                type="button"
                className="btn btn-secondary btn-block"
                onClick={() => installStarterSplit(split.id)}
              >
                <Plus size={16} />
                Dodaj zestaw ({split.routines.length} dni)
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Routine editor modal */}
      {editor && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={editor.id ? 'Edytuj plan' : 'Nowy plan'}
        >
          <div className="modal-sheet">
            <div className="modal-header">
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
                {editor.id ? 'Edytuj plan' : 'Nowy plan'}
              </h2>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setEditor(null)}
                aria-label="Zamknij edytor"
              >
                <X size={20} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label className="field-label" htmlFor="routine-name">
                  Nazwa dnia / planu
                </label>
                <input
                  id="routine-name"
                  type="text"
                  className="input"
                  placeholder="np. FBW A — Siła"
                  value={editor.name}
                  onChange={(e) => {
                    setEditor({ ...editor, name: e.target.value });
                    if (editorError) setEditorError('');
                  }}
                />
              </div>

              <div className="split-2">
                <div>
                  <label className="field-label" htmlFor="routine-split">
                    Grupa / cykl
                  </label>
                  <input
                    id="routine-split"
                    type="text"
                    className="input"
                    placeholder="np. FBW"
                    value={editor.splitGroup}
                    onChange={(e) => setEditor({ ...editor, splitGroup: e.target.value })}
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor="routine-order">
                    Kolejność w rotacji
                  </label>
                  <input
                    id="routine-order"
                    type="number"
                    min="0"
                    step="1"
                    className="input mono"
                    value={editor.orderIndex}
                    onChange={(e) =>
                      setEditor({ ...editor, orderIndex: Number(e.target.value) || 0 })
                    }
                  />
                </div>
              </div>

              <div>
                <label className="field-label" htmlFor="routine-notes">
                  Opis / notatka
                </label>
                <textarea
                  id="routine-notes"
                  rows={2}
                  className="textarea"
                  placeholder="Opcjonalne wskazówki do dnia treningowego..."
                  value={editor.notes}
                  onChange={(e) => setEditor({ ...editor, notes: e.target.value })}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontWeight: 700, fontSize: 15 }}>
                    Ćwiczenia ({editor.exercises.length})
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ minHeight: 38 }}
                    onClick={() => setPickerOpen(true)}
                  >
                    <Plus size={16} />
                    Dodaj ćwiczenie
                  </button>
                </div>

                {editor.exercises.length === 0 ? (
                  <div className="card-subtle muted-text" style={{ fontSize: 13, textAlign: 'center' }}>
                    Brak ćwiczeń. Kliknij „Dodaj ćwiczenie”, aby ułożyć plan.
                  </div>
                ) : (
                  editor.exercises.map((ex, idx) => (
                    <div
                      key={`${ex.exerciseId}-${idx}`}
                      className="card-subtle"
                      style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontWeight: 700, fontSize: 14 }}>
                            {idx + 1}. {ex.name}
                          </div>
                          <span className="muted-text" style={{ fontSize: 12 }}>
                            {ex.muscleGroup}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            disabled={idx === 0}
                            onClick={() => moveExercise(idx, -1)}
                            aria-label="Przesuń wyżej"
                          >
                            <ArrowUp size={16} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            disabled={idx === editor.exercises.length - 1}
                            onClick={() => moveExercise(idx, 1)}
                            aria-label="Przesuń niżej"
                          >
                            <ArrowDown size={16} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            onClick={() => removeExercise(idx)}
                            aria-label="Usuń ćwiczenie"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </div>

                      <div className="form-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                        <div>
                          <label className="field-label">Serie</label>
                          <input
                            type="number"
                            min="1"
                            max="12"
                            className="input mono"
                            value={ex.targetSets}
                            onChange={(e) =>
                              updateExerciseField(idx, 'targetSets', Number(e.target.value) || 1)
                            }
                          />
                        </div>
                        <div>
                          <label className="field-label">Powt. min</label>
                          <input
                            type="number"
                            min="1"
                            max="50"
                            className="input mono"
                            value={ex.repRangeMin}
                            onChange={(e) =>
                              updateExerciseField(idx, 'repRangeMin', Number(e.target.value) || 1)
                            }
                          />
                        </div>
                        <div>
                          <label className="field-label">Powt. max</label>
                          <input
                            type="number"
                            min="1"
                            max="60"
                            className="input mono"
                            value={ex.repRangeMax}
                            onChange={(e) =>
                              updateExerciseField(idx, 'repRangeMax', Number(e.target.value) || 1)
                            }
                          />
                        </div>
                        <div>
                          <label className="field-label">RIR</label>
                          <input
                            type="number"
                            min="0"
                            max="5"
                            className="input mono"
                            value={ex.targetRir}
                            onChange={(e) =>
                              updateExerciseField(idx, 'targetRir', Math.max(0, Math.min(5, Number(e.target.value) || 0)))
                            }
                          />
                        </div>
                        <div>
                          <label className="field-label">Tempo</label>
                          <input
                            type="text"
                            className="input mono"
                            placeholder="3-1-1-0"
                            value={ex.tempo}
                            onChange={(e) => updateExerciseField(idx, 'tempo', e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="field-label">Przerwa (s)</label>
                          <input
                            type="number"
                            min="15"
                            max="600"
                            step="15"
                            className="input mono"
                            value={ex.restSeconds}
                            onChange={(e) =>
                              updateExerciseField(idx, 'restSeconds', Number(e.target.value) || 60)
                            }
                          />
                        </div>
                      </div>

                      <div>
                        <label className="field-label">Krok progresji ciężaru (kg)</label>
                        <select
                          className="select mono"
                          value={ex.weightStepKg}
                          onChange={(e) =>
                            updateExerciseField(idx, 'weightStepKg', Number(e.target.value) || 2.5)
                          }
                        >
                          {WEIGHT_STEP_OPTIONS.map((step) => (
                            <option key={step} value={step}>
                              +{String(step).replace('.', ',')} kg
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {editorError && (
                <div className="badge badge-red" style={{ alignSelf: 'flex-start', padding: '8px 12px' }}>
                  {editorError}
                </div>
              )}
            </div>

            <div className="modal-footer" style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ flex: 1 }}
                onClick={() => setEditor(null)}
              >
                Anuluj
              </button>
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1 }}
                onClick={handleSave}
              >
                Zapisz plan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete confirmation modal */}
      {routineToDelete && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Usunąć plan?"
          onClick={() => setRoutineToDelete(null)}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Usunąć plan?</h3>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setRoutineToDelete(null)}
                aria-label="Zamknij"
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <p className="muted-text" style={{ margin: 0, fontSize: 14 }}>
                Czy na pewno chcesz usunąć plan <strong>{routineToDelete.name}</strong>? Historia ukończonych treningów pozostanie bezpieczna.
              </p>
            </div>
            <div className="modal-footer" style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ flex: 1 }}
                onClick={() => setRoutineToDelete(null)}
              >
                Anuluj
              </button>
              <button
                type="button"
                className="btn btn-danger"
                style={{ flex: 1 }}
                onClick={() => {
                  deleteRoutine(routineToDelete.id);
                  setRoutineToDelete(null);
                  showToast('Usunięto plan.', 'info');
                }}
              >
                Usuń plan
              </button>
            </div>
          </div>
        </div>
      )}

      <ExercisePickerModal
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={handleAddExercise}
        title="Dodaj ćwiczenie do planu"
      />
    </div>
  );
};

export default RoutinesView;
