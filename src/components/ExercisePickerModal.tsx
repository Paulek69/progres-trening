import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ChevronRight, Plus, Search, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MUSCLE_GROUPS, normalizePolishText } from '../data/exercises';
import type { ExerciseDefinition, MuscleGroup } from '../types/workout';

export interface ExercisePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (exercise: ExerciseDefinition) => void;
  title?: string;
}

const DEFAULT_FORM = {
  name: '',
  muscleGroup: 'Klatka' as MuscleGroup,
  equipment: 'Sztanga',
  defaultRepMin: 8,
  defaultRepMax: 12,
  defaultRir: 2,
  defaultTempo: '3-1-1-0',
  weightStepKg: 2.5,
  defaultRestSeconds: 120,
};

export function ExercisePickerModal({
  isOpen,
  onClose,
  onSelect,
  title = 'Wybierz ćwiczenie',
}: ExercisePickerModalProps) {
  const { allExercises, addCustomExercise } = useApp();
  const [query, setQuery] = useState('');
  const [selectedGroup, setSelectedGroup] = useState<MuscleGroup | 'ALL'>('ALL');
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setSelectedGroup('ALL');
      setShowCustomForm(false);
      setFormError(null);
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const filteredExercises = useMemo(() => {
    const normalizedQuery = normalizePolishText(query);
    return allExercises.filter((ex) => {
      if (selectedGroup !== 'ALL' && ex.muscleGroup !== selectedGroup) {
        return false;
      }
      if (!normalizedQuery) return true;
      const haystack = [ex.name, ex.muscleGroup, ex.equipment, ...ex.aliases]
        .map(normalizePolishText)
        .join(' ');
      return haystack.includes(normalizedQuery);
    });
  }, [allExercises, query, selectedGroup]);

  if (!isOpen) return null;

  const handleCreateCustom = (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);

    const trimmedName = form.name.trim();
    if (trimmedName.length < 2) {
      setFormError('Wpisz nazwę ćwiczenia (min. 2 znaki).');
      return;
    }

    const repMin = Math.max(1, Math.min(50, Math.round(form.defaultRepMin)));
    const repMax = Math.max(repMin, Math.min(60, Math.round(form.defaultRepMax)));
    const rir = Math.max(0, Math.min(5, Math.round(form.defaultRir)));
    const step = Math.max(0.5, Math.min(20, Number(form.weightStepKg) || 2.5));
    const rest = Math.max(15, Math.min(600, Math.round(form.defaultRestSeconds) || 90));

    const created = addCustomExercise({
      name: trimmedName,
      aliases: [],
      muscleGroup: form.muscleGroup,
      equipment: form.equipment.trim() || 'Inne',
      defaultRepMin: repMin,
      defaultRepMax: repMax,
      defaultRir: rir,
      defaultTempo: form.defaultTempo.trim() || '2-0-1-0',
      weightStepKg: step,
      defaultRestSeconds: rest,
    });

    setForm(DEFAULT_FORM);
    setShowCustomForm(false);
    onSelect(created);
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="exercise-picker-title"
      onClick={onClose}
    >
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="exercise-picker-title" className="modal-title">
            {title}
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Zamknij wybór ćwiczenia"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="modal-body">
          <div style={{ position: 'relative' }}>
            <Search
              size={18}
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: 12,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--ink-subtle)',
                pointerEvents: 'none',
              }}
            />
            <input
              type="search"
              className="input input-subtle"
              style={{ paddingLeft: 40 }}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Szukaj ćwiczenia lub sprzętu..."
              aria-label="Szukaj ćwiczenia"
            />
          </div>

          <div className="chip-row" role="tablist" aria-label="Filtruj partie mięśniowe">
            <button
              type="button"
              role="tab"
              aria-selected={selectedGroup === 'ALL'}
              className={`chip${selectedGroup === 'ALL' ? ' chip-active' : ''}`}
              onClick={() => setSelectedGroup('ALL')}
            >
              Wszystkie
            </button>
            {MUSCLE_GROUPS.map((group) => (
              <button
                key={group}
                type="button"
                role="tab"
                aria-selected={selectedGroup === group}
                className={`chip${selectedGroup === group ? ' chip-active' : ''}`}
                onClick={() => setSelectedGroup(group)}
              >
                {group}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-block"
            onClick={() => {
              setShowCustomForm((prev) => !prev);
              setFormError(null);
            }}
            aria-expanded={showCustomForm}
          >
            <Plus size={18} aria-hidden="true" />
            {showCustomForm ? 'Ukryj formularz' : 'Dodaj własne ćwiczenie'}
          </button>

          {showCustomForm && (
            <form className="card-subtle form-grid" onSubmit={handleCreateCustom}>
              <div className="field-group">
                <label htmlFor="custom-ex-name" className="field-label">
                  Nazwa ćwiczenia
                </label>
                <input
                  id="custom-ex-name"
                  className="input"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="np. Wyciskanie hantli na skosie"
                  required
                />
              </div>

              <div className="split-2">
                <div className="field-group">
                  <label htmlFor="custom-ex-group" className="field-label">
                    Partia mięśniowa
                  </label>
                  <select
                    id="custom-ex-group"
                    className="select"
                    value={form.muscleGroup}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, muscleGroup: e.target.value as MuscleGroup }))
                    }
                  >
                    {MUSCLE_GROUPS.map((group) => (
                      <option key={group} value={group}>
                        {group}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field-group">
                  <label htmlFor="custom-ex-eq" className="field-label">
                    Sprzęt
                  </label>
                  <input
                    id="custom-ex-eq"
                    className="input"
                    value={form.equipment}
                    onChange={(e) => setForm((f) => ({ ...f, equipment: e.target.value }))}
                    placeholder="np. Hantle"
                  />
                </div>
              </div>

              <div className="split-2">
                <div className="field-group">
                  <label htmlFor="custom-ex-repmin" className="field-label">
                    Powt. od
                  </label>
                  <input
                    id="custom-ex-repmin"
                    type="number"
                    min={1}
                    max={50}
                    className="input mono"
                    value={form.defaultRepMin}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, defaultRepMin: Number(e.target.value) }))
                    }
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="custom-ex-repmax" className="field-label">
                    Powt. do
                  </label>
                  <input
                    id="custom-ex-repmax"
                    type="number"
                    min={1}
                    max={60}
                    className="input mono"
                    value={form.defaultRepMax}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, defaultRepMax: Number(e.target.value) }))
                    }
                  />
                </div>
              </div>

              <div className="split-2">
                <div className="field-group">
                  <label htmlFor="custom-ex-rir" className="field-label">
                    Domyślny RIR
                  </label>
                  <input
                    id="custom-ex-rir"
                    type="number"
                    min={0}
                    max={5}
                    className="input mono"
                    value={form.defaultRir}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, defaultRir: Number(e.target.value) }))
                    }
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="custom-ex-tempo" className="field-label">
                    Tempo
                  </label>
                  <input
                    id="custom-ex-tempo"
                    className="input mono"
                    value={form.defaultTempo}
                    onChange={(e) => setForm((f) => ({ ...f, defaultTempo: e.target.value }))}
                    placeholder="3-1-1-0"
                  />
                </div>
              </div>

              <div className="split-2">
                <div className="field-group">
                  <label htmlFor="custom-ex-step" className="field-label">
                    Skok ciężaru (kg)
                  </label>
                  <input
                    id="custom-ex-step"
                    type="number"
                    min={0.5}
                    max={20}
                    step={0.5}
                    className="input mono"
                    value={form.weightStepKg}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, weightStepKg: Number(e.target.value) }))
                    }
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="custom-ex-rest" className="field-label">
                    Przerwa (s)
                  </label>
                  <input
                    id="custom-ex-rest"
                    type="number"
                    min={15}
                    max={600}
                    step={15}
                    className="input mono"
                    value={form.defaultRestSeconds}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, defaultRestSeconds: Number(e.target.value) }))
                    }
                  />
                </div>
              </div>

              {formError && (
                <div className="alert-box alert-box-danger" role="alert">
                  {formError}
                </div>
              )}

              <button type="submit" className="btn btn-primary btn-block">
                Zapisz i wybierz ćwiczenie
              </button>
            </form>
          )}

          {filteredExercises.length === 0 ? (
            <div className="empty-state">
              <p className="section-title">Brak pasujących ćwiczeń</p>
              <p className="muted-text">
                Zmień frazę wyszukiwania lub dodaj własne ćwiczenie powyżej.
              </p>
            </div>
          ) : (
            <div className="picker-list">
              {filteredExercises.map((exercise) => (
                <button
                  key={exercise.id}
                  type="button"
                  className="picker-row"
                  onClick={() => {
                    onSelect(exercise);
                    onClose();
                  }}
                >
                  <div className="picker-row-main">
                    <div className="inline-row-wrap" style={{ gap: 6 }}>
                      <span className="picker-row-title">{exercise.name}</span>
                      {exercise.isCustom && (
                        <span className="badge badge-blue">Własne</span>
                      )}
                    </div>
                    <div className="picker-row-meta">
                      <span className="badge badge-neutral">{exercise.muscleGroup}</span>
                      <span>{exercise.equipment}</span>
                      <span className="mono">
                        {exercise.defaultRepMin}–{exercise.defaultRepMax} powt. · RIR {exercise.defaultRir} · {exercise.defaultTempo}
                      </span>
                    </div>
                  </div>
                  <ChevronRight
                    size={18}
                    aria-hidden="true"
                    style={{ color: 'var(--ink-subtle)', flexShrink: 0 }}
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
