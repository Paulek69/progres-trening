import { describe, expect, it } from 'vitest';
import {
  EXERCISE_CATALOG,
  MUSCLE_GROUPS,
  STARTER_SPLITS,
  findExerciseById,
  normalizePolishText,
} from '../../data/exercises';
import type {
  ExerciseDefinition,
  LoggedExercise,
  LoggedSet,
  Routine,
  Workout,
} from '../../types/workout';
import {
  buildPlanForRoutine,
  computeExerciseProgression,
  detectPersonalRecords,
  estimate1RM,
  formatKg,
  generateNextTrainingDay,
  parseTempo,
  roundToStep,
} from '../progressionEngine';

function makeSet(overrides: Partial<LoggedSet> = {}): LoggedSet {
  return {
    id: overrides.id ?? 's1',
    setNumber: overrides.setNumber ?? 1,
    weightKg: overrides.weightKg ?? 80,
    reps: overrides.reps ?? 8,
    rir: overrides.rir ?? 2,
    tempo: overrides.tempo ?? '3-1-1-0',
    setType: overrides.setType ?? 'normal',
    completed: overrides.completed ?? true,
  };
}

function makeLoggedExercise(
  sets: LoggedSet[],
  overrides: Partial<LoggedExercise> = {}
): LoggedExercise {
  return {
    id: overrides.id ?? 'le-1',
    exerciseId: overrides.exerciseId ?? 'bench-press-barbell',
    name: overrides.name ?? 'Wyciskanie sztangi na ławce płaskiej',
    muscleGroup: overrides.muscleGroup ?? 'Klatka',
    tempo: overrides.tempo ?? '3-1-1-0',
    repRangeMin: overrides.repRangeMin ?? 6,
    repRangeMax: overrides.repRangeMax ?? 8,
    targetRir: overrides.targetRir ?? 2,
    weightStepKg: overrides.weightStepKg ?? 2.5,
    restSeconds: overrides.restSeconds ?? 180,
    sets,
  };
}

function makeWorkout(
  id: string,
  routineId: string,
  finishedAt: string,
  exercises: LoggedExercise[]
): Workout {
  return {
    id,
    routineId,
    routineName: 'Test',
    startedAt: finishedAt,
    finishedAt,
    durationSeconds: 3600,
    totalVolumeKg: 0,
    totalSets: 0,
    totalReps: 0,
    notes: '',
    exercises,
    personalRecords: [],
  };
}

describe('exercises catalog and starter splits', () => {
  it('defines all 9 Polish muscle groups and 45+ unique exercises', () => {
    expect(MUSCLE_GROUPS).toHaveLength(9);
    expect(EXERCISE_CATALOG.length).toBeGreaterThanOrEqual(45);

    const ids = new Set(EXERCISE_CATALOG.map((e) => e.id));
    expect(ids.size).toBe(EXERCISE_CATALOG.length);

    for (const group of MUSCLE_GROUPS) {
      expect(EXERCISE_CATALOG.some((e) => e.muscleGroup === group)).toBe(true);
    }
  });

  it('normalizes Polish diacritics and whitespace cleanly', () => {
    expect(normalizePolishText('  Wyciskanie   Żołnierskie — Ławka  ')).toBe(
      'wyciskanie zolnierskie — lawka'
    );
    expect(normalizePolishText('ĄĆĘŁŃÓŚŹŻ ąćęłńóśźż')).toBe(
      'acelnoszz acelnoszz'
    );
  });

  it('contains 6 starter splits referencing valid catalog IDs', () => {
    expect(STARTER_SPLITS).toHaveLength(6);
    expect(STARTER_SPLITS.map((s) => s.name)).toEqual([
      'Plan v3 (Góra + pod rower)',
      'Plan Oliwki (Pośladek, Podciąganie, Core)',
      'FBW A / B',
      'Push / Pull / Legs',
      'Góra / Dół (Upper / Lower)',
      'Pośladki & Góra',
    ]);
    const glutes = STARTER_SPLITS.find((s) => s.name === 'Pośladki & Góra');
    expect(glutes?.audienceTag).toBe('Dla niej');

    for (const split of STARTER_SPLITS) {
      for (const routine of split.routines) {
        expect(routine.exercises.length).toBeGreaterThan(0);
        for (const ex of routine.exercises) {
          expect(findExerciseById(ex.exerciseId)).toBeDefined();
        }
      }
    }
  });

  it('finds custom exercises when not in default catalog', () => {
    const custom: ExerciseDefinition = {
      id: 'custom-belt-squat',
      name: 'Belt squat',
      aliases: ['przysiad z pasem'],
      muscleGroup: 'Nogi',
      equipment: 'Maszyna',
      defaultRepMin: 8,
      defaultRepMax: 12,
      defaultRir: 2,
      defaultTempo: '3-1-1-0',
      weightStepKg: 2.5,
      defaultRestSeconds: 120,
      isCustom: true,
    };
    expect(findExerciseById('custom-belt-squat')).toBeUndefined();
    expect(findExerciseById('custom-belt-squat', [custom])?.name).toBe(
      'Belt squat'
    );
  });
});

describe('parseTempo', () => {
  it('parses standard, short, space-separated, compact, and X notations', () => {
    expect(parseTempo('3-1-1-0')).toEqual({
      eccentric: 3,
      pauseBottom: 1,
      concentric: 1,
      pauseTop: 0,
      totalTutSec: 5,
    });
    expect(parseTempo('3-1-1')).toEqual({
      eccentric: 3,
      pauseBottom: 1,
      concentric: 1,
      pauseTop: 0,
      totalTutSec: 5,
    });
    expect(parseTempo('3 1 1')).toEqual({
      eccentric: 3,
      pauseBottom: 1,
      concentric: 1,
      pauseTop: 0,
      totalTutSec: 5,
    });
    expect(parseTempo('3112')).toEqual({
      eccentric: 3,
      pauseBottom: 1,
      concentric: 1,
      pauseTop: 2,
      totalTutSec: 7,
    });
    expect(parseTempo('3-1-X-0')).toEqual({
      eccentric: 3,
      pauseBottom: 1,
      concentric: 1,
      pauseTop: 0,
      totalTutSec: 5,
    });
    expect(parseTempo('X')).toEqual({
      eccentric: 1,
      pauseBottom: 0,
      concentric: 1,
      pauseTop: 0,
      totalTutSec: 2,
    });
  });

  it('falls back gracefully to 2-0-1-0 on invalid input', () => {
    const fallback = {
      eccentric: 2,
      pauseBottom: 0,
      concentric: 1,
      pauseTop: 0,
      totalTutSec: 3,
    };
    expect(parseTempo('')).toEqual(fallback);
    expect(parseTempo('abc')).toEqual(fallback);
    expect(parseTempo('3-1')).toEqual(fallback);
  });
});

describe('roundToStep, estimate1RM, formatKg', () => {
  it('rounds cleanly across standard gym steps without float drift', () => {
    expect(roundToStep(81.3, 2.5)).toBe(82.5);
    expect(roundToStep(81.2, 2.5)).toBe(80);
    expect(roundToStep(60.625, 1.25)).toBe(61.25);
    expect(roundToStep(0.3, 0.5)).toBe(0.5);
    expect(roundToStep(72, 5)).toBe(70);
    expect(roundToStep(73, 5)).toBe(75);
    expect(roundToStep(-10, 2.5)).toBe(0);
    expect(roundToStep(0, 2.5)).toBe(0);
  });

  it('estimates 1RM accurately with edge cases', () => {
    expect(estimate1RM(100, 1)).toBe(100);
    expect(estimate1RM(100, 0)).toBe(0);
    expect(estimate1RM(0, 10)).toBe(0);
    expect(estimate1RM(-50, 5)).toBe(0);
    expect(estimate1RM(100, 10)).toBe(133.3);
    expect(estimate1RM(80, 8)).toBe(101.3);
  });

  it('formats kilograms using Polish decimal commas', () => {
    expect(formatKg(82.5)).toBe('82,5 kg');
    expect(formatKg(80)).toBe('80 kg');
    expect(formatKg(61.25)).toBe('61,25 kg');
    expect(formatKg(-0)).toBe('0 kg');
  });
});

describe('computeExerciseProgression', () => {
  const benchConfig = {
    exerciseId: 'bench-press-barbell',
    name: 'Wyciskanie sztangi na ławce płaskiej',
    repRangeMin: 6,
    repRangeMax: 8,
    targetRir: 2,
    tempo: '3-1-1-0',
    weightStepKg: 2.5,
  };

  it('ignores warmup sets and falls back gracefully when no working sets completed', () => {
    const rec = computeExerciseProgression(
      benchConfig,
      [
        makeSet({ weightKg: 40, reps: 10, setType: 'warmup', completed: true }),
        makeSet({ weightKg: 80, reps: 8, completed: false }),
      ],
      [],
      'balanced'
    );
    expect(rec.action).toBe('hold');
    expect(rec.targetWeightKg).toBe(0);
    expect(rec.targetReps).toBe(6);
  });

  it('recommends tempo_fix when eccentric phase is rushed by >= 2s', () => {
    const rec = computeExerciseProgression(
      benchConfig,
      [
        makeSet({ weightKg: 80, reps: 8, rir: 2, tempo: '1-0-1-0' }),
        makeSet({ weightKg: 80, reps: 8, rir: 2, tempo: '1-0-1-0' }),
      ],
      [],
      'balanced'
    );
    expect(rec.action).toBe('tempo_fix');
    expect(rec.deltaLabel).toBe('Popraw tempo');
    expect(rec.targetWeightKg).toBe(80);
  });

  it('does not trigger tempo_fix when set tempo is blank', () => {
    const rec = computeExerciseProgression(
      benchConfig,
      [makeSet({ weightKg: 80, reps: 8, rir: 2, tempo: '' })],
      [],
      'balanced'
    );
    expect(rec.action).toBe('increase_weight');
  });

  it('progresses bodyweight exercises by reps only and never negative weight', () => {
    const pullUpConfig = {
      exerciseId: 'pull-up-overhand',
      name: 'Podciąganie',
      repRangeMin: 6,
      repRangeMax: 10,
      targetRir: 1,
      tempo: '3-0-1-1',
      weightStepKg: 0,
    };

    const plusOne = computeExerciseProgression(
      pullUpConfig,
      [makeSet({ weightKg: 0, reps: 8, rir: 1 })],
      [],
      'balanced'
    );
    expect(plusOne.action).toBe('increase_reps');
    expect(plusOne.targetWeightKg).toBe(0);
    expect(plusOne.targetReps).toBe(9);

    const plusTwo = computeExerciseProgression(
      pullUpConfig,
      [makeSet({ weightKg: 0, reps: 8, rir: 3 })],
      [],
      'balanced'
    );
    expect(plusTwo.action).toBe('increase_reps');
    expect(plusTwo.targetWeightKg).toBe(0);
    expect(plusTwo.targetReps).toBe(10);

    const hold = computeExerciseProgression(
      pullUpConfig,
      [makeSet({ weightKg: 0, reps: 8, rir: 0 })],
      [
        makeLoggedExercise([makeSet({ weightKg: 0, reps: 8, rir: 0 })]),
        makeLoggedExercise([makeSet({ weightKg: 0, reps: 8, rir: 0 })]),
      ],
      'balanced'
    );
    expect(hold.action).toBe('hold');
    expect(hold.targetWeightKg).toBe(0);
  });

  it('triggers -10% deload with RIR 3 on 3-session plateau and low reserve', () => {
    const prev1 = makeLoggedExercise([makeSet({ weightKg: 100, reps: 6, rir: 1 })]);
    const prev2 = makeLoggedExercise([makeSet({ weightKg: 100, reps: 6, rir: 1 })]);
    const rec = computeExerciseProgression(
      benchConfig,
      [
        makeSet({ weightKg: 100, reps: 6, rir: 1 }),
        makeSet({ weightKg: 100, reps: 6, rir: 0 }),
      ],
      [prev1, prev2],
      'balanced'
    );
    expect(rec.action).toBe('deload');
    expect(rec.targetWeightKg).toBe(90);
    expect(rec.targetRir).toBe(3);
    expect(rec.deltaLabel).toBe('Deload -10%');
  });

  it('increases weight at top of rep range with target RIR', () => {
    const rec = computeExerciseProgression(
      benchConfig,
      [
        makeSet({ weightKg: 80, reps: 8, rir: 2 }),
        makeSet({ weightKg: 80, reps: 8, rir: 2 }),
      ],
      [],
      'balanced'
    );
    expect(rec.action).toBe('increase_weight');
    expect(rec.targetWeightKg).toBe(82.5);
    expect(rec.targetReps).toBe(6);
    expect(rec.deltaLabel).toBe('+2,5 kg');
  });

  it('handles very large reserve (+2 RIR) appropriately', () => {
    const jump = computeExerciseProgression(
      benchConfig,
      [makeSet({ weightKg: 80, reps: 7, rir: 4 })],
      [],
      'balanced'
    );
    expect(jump.action).toBe('increase_weight');
    expect(jump.targetWeightKg).toBe(82.5);

    const plusTwo = computeExerciseProgression(
      { ...benchConfig, repRangeMin: 8, repRangeMax: 12 },
      [makeSet({ weightKg: 60, reps: 9, rir: 4 })],
      [],
      'balanced'
    );
    expect(plusTwo.action).toBe('increase_reps');
    expect(plusTwo.targetReps).toBe(11);
    expect(plusTwo.deltaLabel).toBe('+2 powt.');
  });

  it('applies strength vs hypertrophy style adjustments', () => {
    const nearTopSets = [makeSet({ weightKg: 80, reps: 7, rir: 2 })];
    expect(
      computeExerciseProgression(benchConfig, nearTopSets, [], 'strength').action
    ).toBe('increase_weight');
    expect(
      computeExerciseProgression(benchConfig, nearTopSets, [], 'hypertrophy')
        .action
    ).toBe('increase_reps');

    const easyNearTop = [makeSet({ weightKg: 80, reps: 7, rir: 4 })];
    expect(
      computeExerciseProgression(benchConfig, easyNearTop, [], 'hypertrophy')
        .action
    ).toBe('increase_reps');
    expect(
      computeExerciseProgression(benchConfig, easyNearTop, [], 'balanced')
        .action
    ).toBe('increase_weight');
  });

  it('steps back one weight step when below repRangeMin at grinder RIR <= 0.5', () => {
    const rec = computeExerciseProgression(
      benchConfig,
      [makeSet({ weightKg: 85, reps: 4, rir: 0 })],
      [],
      'balanced'
    );
    expect(rec.action).toBe('hold');
    expect(rec.targetWeightKg).toBe(82.5);
    expect(rec.deltaLabel).toBe('-2,5 kg');
    expect(rec.targetReps).toBe(6);

    const minWeightRec = computeExerciseProgression(
      benchConfig,
      [makeSet({ weightKg: 2.5, reps: 4, rir: 0.5 })],
      [],
      'balanced'
    );
    expect(minWeightRec.action).toBe('hold');
    expect(minWeightRec.targetWeightKg).toBe(2.5);
  });

  it('adds 1 rep in target zone and holds when reserve is too low', () => {
    const addRep = computeExerciseProgression(
      benchConfig,
      [makeSet({ weightKg: 80, reps: 6, rir: 2 })],
      [],
      'balanced'
    );
    expect(addRep.action).toBe('increase_reps');
    expect(addRep.targetReps).toBe(7);
    expect(addRep.deltaLabel).toBe('+1 powt.');

    const holdLowRir = computeExerciseProgression(
      benchConfig,
      [makeSet({ weightKg: 80, reps: 7, rir: 1 })],
      [],
      'balanced'
    );
    expect(holdLowRir.action).toBe('hold');
    expect(holdLowRir.targetReps).toBe(7);
    expect(holdLowRir.deltaLabel).toBe('Utrzymaj');
  });
});

describe('detectPersonalRecords', () => {
  it('detects weight, e1rm, and volume PRs while ignoring warmups', () => {
    const prev = makeWorkout('w1', 'r1', '2026-12-01T10:00:00Z', [
      makeLoggedExercise([
        makeSet({ id: 'w-wu', weightKg: 120, reps: 1, setType: 'warmup' }),
        makeSet({ id: 'w-1', weightKg: 80, reps: 8 }),
        makeSet({ id: 'w-2', weightKg: 80, reps: 8 }),
      ]),
    ]);

    const current = makeWorkout('w2', 'r1', '2026-12-08T10:00:00Z', [
      makeLoggedExercise([
        makeSet({ id: 'c-1', weightKg: 85, reps: 8 }),
        makeSet({ id: 'c-2', weightKg: 85, reps: 8 }),
      ]),
    ]);

    const prs = detectPersonalRecords(current, [prev]);
    expect(prs).toEqual([
      {
        exerciseId: 'bench-press-barbell',
        exerciseName: 'Wyciskanie sztangi na ławce płaskiej',
        type: 'weight',
        value: 85,
        previousValue: 80,
      },
      {
        exerciseId: 'bench-press-barbell',
        exerciseName: 'Wyciskanie sztangi na ławce płaskiej',
        type: 'e1rm',
        value: estimate1RM(85, 8),
        previousValue: estimate1RM(80, 8),
      },
      {
        exerciseId: 'bench-press-barbell',
        exerciseName: 'Wyciskanie sztangi na ławce płaskiej',
        type: 'volume',
        value: 1360,
        previousValue: 1280,
      },
    ]);
  });

  it('returns empty array when no prior workout history exists or values only tie', () => {
    const w1 = makeWorkout('w1', 'r1', '2026-12-01T10:00:00Z', [
      makeLoggedExercise([makeSet({ weightKg: 80, reps: 8 })]),
    ]);
    expect(detectPersonalRecords(w1, [])).toEqual([]);
    expect(detectPersonalRecords(w1, [w1])).toEqual([]);
  });
});

describe('generateNextTrainingDay', () => {
  const routines: Routine[] = [
    {
      id: 'fbw-b',
      name: 'FBW B',
      splitGroup: 'FBW',
      orderIndex: 1,
      notes: '',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
      exercises: [
        {
          exerciseId: 'rdl-barbell',
          name: 'Rumuński martwy ciąg (RDL)',
          muscleGroup: 'Nogi',
          targetSets: 3,
          repRangeMin: 8,
          repRangeMax: 10,
          targetRir: 2,
          tempo: '3-1-1-0',
          weightStepKg: 2.5,
          restSeconds: 150,
        },
      ],
    },
    {
      id: 'fbw-a',
      name: 'FBW A',
      splitGroup: 'FBW',
      orderIndex: 0,
      notes: '',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
      exercises: [
        {
          exerciseId: 'bench-press-barbell',
          name: 'Wyciskanie sztangi na ławce płaskiej',
          muscleGroup: 'Klatka',
          targetSets: 3,
          repRangeMin: 6,
          repRangeMax: 8,
          targetRir: 2,
          tempo: '3-1-1-0',
          weightStepKg: 2.5,
          restSeconds: 180,
        },
        {
          exerciseId: 'barbell-curl',
          name: 'Uginanie ramion ze sztangą stojąc',
          muscleGroup: 'Biceps',
          targetSets: 2,
          repRangeMin: 10,
          repRangeMax: 12,
          targetRir: 1,
          tempo: '3-0-1-1',
          weightStepKg: 1.25,
          restSeconds: 75,
        },
      ],
    },
  ];

  it('returns null when routines list is empty', () => {
    expect(generateNextTrainingDay([], [], 'r1', 'balanced')).toBeNull();
  });

  it('rotates and wraps around by orderIndex, computing previousSummary and progression', () => {
    const workouts: Workout[] = [
      makeWorkout('w-old', 'fbw-a', '2026-12-01T10:00:00Z', [
        makeLoggedExercise([makeSet({ weightKg: 75, reps: 8, rir: 2 })]),
      ]),
      makeWorkout('w-new', 'fbw-a', '2026-12-10T10:00:00Z', [
        makeLoggedExercise([makeSet({ weightKg: 80, reps: 8, rir: 2 })]),
      ]),
    ];

    const plan = generateNextTrainingDay(
      routines,
      workouts,
      'fbw-b',
      'balanced',
      'w-new'
    );
    expect(plan).not.toBeNull();
    expect(plan!.routineId).toBe('fbw-a');
    expect(plan!.basedOnWorkoutId).toBe('w-new');
    expect(plan!.summaryNote).toContain('FBW A');

    const bench = plan!.exercises[0];
    expect(bench.previousSummary).toBe('80 kg × 8 @ RIR 2');
    expect(bench.action).toBe('increase_weight');
    expect(bench.targetWeightKg).toBe(82.5);
    expect(bench.targetReps).toBe(6);

    const curl = plan!.exercises[1];
    expect(curl.previousSummary).toBe('');
    expect(curl.deltaLabel).toBe('Start');
  });

  it('computes live progression for any selected routine day even when rotation points elsewhere', () => {
    const routine1: Routine = {
      id: 't1',
      name: 'Trening 1',
      splitGroup: 'Plan',
      orderIndex: 0,
      notes: '',
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T10:00:00Z',
      exercises: [
        {
          exerciseId: 'leg-press',
          name: 'Wypychanie nóg na suwnicy',
          muscleGroup: 'Nogi',
          targetSets: 3,
          repRangeMin: 8,
          repRangeMax: 10,
          targetRir: 2,
          tempo: '3-1-1-0',
          weightStepKg: 5,
          restSeconds: 165,
          startingWeightKg: 80,
        },
      ],
    };

    const routine2: Routine = {
      id: 't2',
      name: 'Trening 2',
      splitGroup: 'Plan',
      orderIndex: 1,
      notes: '',
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T10:00:00Z',
      exercises: [
        {
          exerciseId: 'incline-bench-dumbbell',
          name: 'Wyciskanie hantli na ławce skośnej',
          muscleGroup: 'Klatka',
          targetSets: 3,
          repRangeMin: 10,
          repRangeMax: 12,
          targetRir: 2,
          tempo: '3-1-1-0',
          weightStepKg: 2,
          restSeconds: 90,
          startingWeightKg: 10,
        },
      ],
    };

    const w1 = makeWorkout('w1', 't1', '2026-12-30T10:00:00Z', [
      makeLoggedExercise(
        [
          makeSet({ id: 's1', weightKg: 80, reps: 8, rir: 2, tempo: '3-1-1-0' }),
          makeSet({ id: 's2', weightKg: 80, reps: 8, rir: 2, tempo: '3-1-1-0' }),
          makeSet({ id: 's3', weightKg: 80, reps: 8, rir: 2, tempo: '3-1-1-0' }),
        ],
        {
          exerciseId: 'leg-press',
          name: 'Wypychanie nóg na suwnicy',
          muscleGroup: 'Nogi',
          tempo: '3-1-1-0',
          repRangeMin: 8,
          repRangeMax: 10,
          targetRir: 2,
          weightStepKg: 5,
        }
      ),
    ]);

    const w2 = makeWorkout('w2', 't2', '2026-12-30T12:00:00Z', [
      makeLoggedExercise(
        [
          makeSet({ id: 'p1', weightKg: 12, reps: 10, rir: 2, tempo: '3-1-1-0' }),
          makeSet({ id: 'p2', weightKg: 12, reps: 10, rir: 2, tempo: '3-1-1-0' }),
          makeSet({ id: 'p3', weightKg: 12, reps: 10, rir: 2, tempo: '3-1-1-0' }),
        ],
        {
          exerciseId: 'incline-bench-dumbbell',
          name: 'Wyciskanie hantli na ławce skośnej',
          muscleGroup: 'Klatka',
          tempo: '3-1-1-0',
          repRangeMin: 10,
          repRangeMax: 12,
          targetRir: 2,
          weightStepKg: 2,
        }
      ),
    ]);

    const t1Plan = buildPlanForRoutine(routine1, [w2, w1], 'balanced');
    expect(t1Plan.exercises[0].targetWeightKg).toBe(80);
    expect(t1Plan.exercises[0].targetReps).toBe(9);
    expect(t1Plan.exercises[0].deltaLabel).toBe('+1 powt.');

    const t2Plan = buildPlanForRoutine(routine2, [w2, w1], 'balanced');
    expect(t2Plan.exercises[0].targetWeightKg).toBe(12);
    expect(t2Plan.exercises[0].targetReps).toBe(11);
    expect(t2Plan.exercises[0].deltaLabel).toBe('+1 powt.');
  });
});
