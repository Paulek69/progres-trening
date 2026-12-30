import { findExerciseById } from './exercises';
import { createProgressSnapshot } from '../lib/aiCoach';
import {
  computeExerciseProgression,
  generateNextTrainingDay,
} from '../lib/progressionEngine';
import type {
  LoggedExercise,
  LoggedSet,
  ProfileData,
  Routine,
  RoutineExercise,
  Workout,
} from '../types/workout';

export const IMPORTED_SEED_VERSION = 4;

export const PAWEL_TODAY_WORKOUT_ID = 'pawel-2026-12-30-t2';

export const OLD_SEEDED_WORKOUT_IDS: ReadonlySet<string> = new Set([
  'pawel-w1-t1',
  'pawel-w1-t2',
  'pawel-w1-t3',
  'pawel-w2-t1',
  'pawel-w2-t2',
  'pawel-w2-t3',
  'pawel-w3-t1',
  'pawel-w3-t2',
  'pawel-w3-t3',
  'oliwka-w1-t1',
  'oliwka-w1-t2',
  'oliwka-w2-t1',
  'oliwka-w2-t2',
  'oliwka-w3-t1',
]);

const SEED_CREATED_AT = '2026-12-30T12:00:00.000Z';

function rx(
  exerciseId: string,
  targetSets: number,
  repRangeMin: number,
  repRangeMax: number,
  targetRir: number,
  tempo: string,
  weightStepKg: number,
  restSeconds: number,
  startingWeightKg = 0,
  nameOverride?: string,
): RoutineExercise {
  const def = findExerciseById(exerciseId);
  if (!def) {
    throw new Error(`Nieznane ćwiczenie w planie: ${exerciseId}`);
  }
  return {
    exerciseId: def.id,
    name: nameOverride ?? def.name,
    muscleGroup: def.muscleGroup,
    targetSets,
    repRangeMin,
    repRangeMax,
    targetRir,
    tempo,
    weightStepKg,
    restSeconds,
    startingWeightKg,
  };
}

export function buildPawelRoutines(idPrefix = 'pawel'): Routine[] {
  const splitGroup = 'Plan v3 (Góra + pod rower)';
  return [
    {
      id: `${idPrefix}-t1`,
      name: 'Trening 1 – Dół A + Góra + Brzuch',
      splitGroup,
      orderIndex: 0,
      notes:
        'Rozgrzewka przed dniami nóg: 90/90 Hip Lift z piłką (2×5 wydechów), zginacze bioder w klęku (2×30–45 s/str.), Dead bug (2×10/str.), Glute Bridge z piłką (2×15, 2 s pauzy), krótki obwód z gumami (1–2×12 lekko).\nSuperseria 4a/4b: Przywodzenie + Odwodzenie na maszynie bez przerwy.\nWiosłowanie jednorącz na wyciągu zaczynaj od słabszej strony.',
      exercises: [
        rx('leg-press', 3, 8, 10, 2, '3-1-1-0', 5, 165, 80),
        rx('leg-curl', 3, 10, 12, 2, '3-0-1-1', 2.5, 90, 35),
        rx('single-arm-cable-row', 3, 10, 12, 2, '2-1-1-1', 2.5, 60, 0),
        rx('hip-adduction-machine', 3, 12, 15, 1, '2-1-1-1', 2.5, 15, 30),
        rx('hip-abduction-machine', 3, 12, 15, 1, '2-1-1-1', 2.5, 75, 37.5),
        rx('reverse-crunch', 3, 10, 15, 2, '2-1-1-1', 0, 60, 0),
      ],
      createdAt: SEED_CREATED_AT,
      updatedAt: SEED_CREATED_AT,
    },
    {
      id: `${idPrefix}-t2`,
      name: 'Trening 2 – Barki/Obojczyk + Góra + Brzuch',
      splitGroup,
      orderIndex: 1,
      notes:
        'Blok na barki i obojczyk: leżenie na boku wyciskanie hantla (3×12–15), Head pull / Face pull w wykroku na gumie (3×12–15), klęk podparty odbijanie (2–3×6–8/kier.), pulsowanie przy ścianie (3×5).\nSuperseria 2a/2b: na jednej ławce skośnej.\nSuperseria 3a/3b: Biceps + Triceps na wyciągu.\nInterwały na rowerku: 30 s mocno / 30 s lekko.',
      exercises: [
        rx('shoulder-clavicle-block', 3, 12, 15, 2, '2-1-1-1', 0, 60, 0),
        rx(
          'chest-supported-row',
          3,
          10,
          12,
          2,
          '2-1-1-1',
          2,
          15,
          10,
          'Wiosłowanie hantlami na ławce skośnej',
        ),
        rx('incline-bench-dumbbell', 3, 10, 12, 2, '3-1-1-0', 2, 90, 10),
        rx('cable-curl', 3, 10, 12, 2, '2-0-1-1', 2.5, 15, 15),
        rx('tricep-pushdown-cable', 3, 10, 12, 2, '2-0-1-1', 2.5, 75, 15),
        rx('hollow-body-hold', 3, 25, 35, 2, '1-0-1-0', 0, 60, 0),
        rx('stationary-bike-intervals', 1, 11, 15, 2, '1-0-1-0', 0, 60, 0),
      ],
      createdAt: SEED_CREATED_AT,
      updatedAt: SEED_CREATED_AT,
    },
    {
      id: `${idPrefix}-t3`,
      name: 'Trening 3 – Dół B + Góra (Ściąganie)',
      splitGroup,
      orderIndex: 2,
      notes:
        'Rozgrzewka przed dniami nóg: 90/90 Hip Lift z piłką, zginacze bioder, Dead bug, Glute Bridge z piłką, obwód z gumami.\nŚciąganie drążka zaczynaj od symetrycznego ściągnięcia łopatek w dół.\nJeśli w Copenhagen Plank czuć obojczyk, zamień na Adductor Squeeze z piłką (3×20–30 s).',
      exercises: [
        rx('bulgarian-split-squat', 3, 8, 10, 2, '3-1-1-0', 2, 90, 10),
        rx('nordic-ball-curl', 3, 10, 12, 2, '3-1-1-1', 0, 75, 0),
        rx('one-leg-hip-thrust', 3, 10, 12, 2, '2-0-1-2', 2, 90, 6),
        rx('lat-pulldown', 3, 10, 12, 2, '2-1-1-1', 2.5, 90, 0),
        rx('copenhagen-plank', 3, 15, 40, 2, '1-0-1-0', 0, 60, 0),
      ],
      createdAt: SEED_CREATED_AT,
      updatedAt: SEED_CREATED_AT,
    },
  ];
}

export function buildOliwiaRoutines(idPrefix = 'oliwia'): Routine[] {
  const splitGroup = 'Plan Oliwii (Pośladek, Podciąganie, Core)';
  return [
    {
      id: `${idPrefix}-t1`,
      name: 'Trening 1 – Pośladek, tył uda, podciąganie',
      splitGroup,
      orderIndex: 0,
      notes:
        'Rozgrzewka: Dead bug 2×10/str. (lędźwia dociśnięte do podłogi) + Glute Bridge z piłką między kolanami 2×15 (2 s pauzy na górze).\nObwód 4a–4c (Clamshells + odwodzenie bok + tył) wykonuj jedno po drugim na obie nogi, potem 60–90 s przerwy.',
      exercises: [
        rx('rdl-barbell', 3, 10, 10, 2, '3-1-1-1', 2.5, 90, 15),
        rx('bulgarian-split-squat', 3, 8, 10, 2, '2-0-X-1', 1, 90, 5),
        rx('negative-pull-up', 3, 3, 6, 2, '4-0-1-1', 0, 90, 0),
        rx('band-clamshells', 3, 12, 15, 2, '2-1-1-1', 0, 15, 0),
        rx('band-side-abduction', 3, 12, 15, 2, '2-1-1-1', 0, 15, 0),
        rx('band-rear-kickback', 3, 12, 15, 2, '2-1-1-1', 0, 75, 0),
        rx('plank', 3, 30, 60, 2, '1-0-1-0', 0, 60, 0),
      ],
      createdAt: SEED_CREATED_AT,
      updatedAt: SEED_CREATED_AT,
    },
    {
      id: `${idPrefix}-t2`,
      name: 'Trening 2 – Sumo, suwnica, pośladek, góra',
      splitGroup,
      orderIndex: 1,
      notes:
        'Rozgrzewka: Dead bug 2×10/str. + Glute Bridge z piłką 2×15 (2 s pauzy).\nSuperseria 4a/4b: Ściąganie drążka + OHP hantlami, potem 60–90 s przerwy.\nSuwnica: stopy wyżej i nieco szerzej (akcent pośladek).',
      exercises: [
        rx('sumo-deadlift', 4, 6, 10, 2, '2-1-X-1', 2.5, 120, 20),
        rx('leg-press', 3, 10, 10, 2, '3-0-1-0', 5, 90, 40),
        rx('hip-thrust-barbell', 3, 10, 10, 2, '2-0-1-1', 5, 90, 20),
        rx('lat-pulldown', 3, 10, 12, 2, '2-1-1-1', 2.5, 15, 20),
        rx('shoulder-press-dumbbell', 3, 10, 12, 2, '2-0-1-0', 1, 75, 4),
        rx('hanging-leg-raise', 3, 8, 15, 2, '2-1-1-0', 0, 60, 0),
      ],
      createdAt: SEED_CREATED_AT,
      updatedAt: SEED_CREATED_AT,
    },
  ];
}

export function buildOliwkaRoutines(idPrefix = 'oliwia'): Routine[] {
  return buildOliwiaRoutines(idPrefix);
}

function makeLoggedExercise(
  workoutId: string,
  idx: number,
  exerciseId: string,
  name: string,
  muscleGroup: RoutineExercise['muscleGroup'],
  tempo: string,
  repRangeMin: number,
  repRangeMax: number,
  targetRir: number,
  weightStepKg: number,
  restSeconds: number,
  weightKg: number,
  reps: number,
  rir: number,
  setsCount = 3,
): LoggedExercise {
  const sets: LoggedSet[] = Array.from({ length: setsCount }, (_, sIdx) => ({
    id: `${workoutId}-e${idx}-s${sIdx + 1}`,
    setNumber: sIdx + 1,
    weightKg,
    reps,
    rir,
    tempo,
    setType: 'normal',
    completed: true,
  }));

  const nextPrescription = computeExerciseProgression(
    {
      exerciseId,
      name,
      repRangeMin,
      repRangeMax,
      targetRir,
      tempo,
      weightStepKg,
    },
    sets,
    [],
    'balanced',
  );

  return {
    id: `${workoutId}-ex-${idx}`,
    exerciseId,
    name,
    muscleGroup,
    tempo,
    repRangeMin,
    repRangeMax,
    targetRir,
    weightStepKg,
    restSeconds,
    sets,
    nextPrescription,
  };
}

export function buildPawelTodayWorkout(routines: Routine[]): Workout {
  const t2 = routines.find((r) => r.id === 'pawel-t2');
  const routineId = t2?.id ?? 'pawel-t2';
  const routineName = t2?.name ?? 'Trening 2 – Barki/Obojczyk + Góra + Brzuch';

  const exercises: LoggedExercise[] = [
    makeLoggedExercise(
      PAWEL_TODAY_WORKOUT_ID,
      0,
      'chest-supported-row',
      'Wiosłowanie hantlami na ławce skośnej',
      'Plecy',
      '2-1-1-1',
      10,
      12,
      2,
      2,
      15,
      12,
      10,
      2,
      3,
    ),
    makeLoggedExercise(
      PAWEL_TODAY_WORKOUT_ID,
      1,
      'incline-bench-dumbbell',
      'Wyciskanie hantli na ławce skośnej',
      'Klatka',
      '3-1-1-0',
      10,
      12,
      2,
      2,
      90,
      12,
      10,
      2,
      3,
    ),
    makeLoggedExercise(
      PAWEL_TODAY_WORKOUT_ID,
      2,
      'cable-curl',
      'Biceps (hantle / wyciąg)',
      'Biceps',
      '2-0-1-1',
      10,
      12,
      2,
      2.5,
      15,
      0,
      10,
      2,
      3,
    ),
    makeLoggedExercise(
      PAWEL_TODAY_WORKOUT_ID,
      3,
      'tricep-pushdown-cable',
      'Triceps (hantle / wyciąg)',
      'Triceps',
      '2-0-1-1',
      10,
      12,
      2,
      2.5,
      75,
      0,
      10,
      2,
      3,
    ),
  ];

  return {
    id: PAWEL_TODAY_WORKOUT_ID,
    routineId,
    routineName,
    startedAt: '2026-12-30T18:15:00.000Z',
    finishedAt: '2026-12-30T19:00:00.000Z',
    durationSeconds: 2700,
    totalVolumeKg: 720,
    totalSets: 12,
    totalReps: 120,
    notes:
      'Wiosłowanie i wyciskanie na ławce skośnej: 3×10 @ 12 kg (RIR 2). Biceps i triceps: RIR 2 (ciężar i dokładne powtórzenia nieznane — do wpisania następnym razem).',
    exercises,
    personalRecords: [],
  };
}

export function buildPawelProfileData(): ProfileData {
  const routines = buildPawelRoutines('pawel');
  const todayWorkout = buildPawelTodayWorkout(routines);
  const workouts = [todayWorkout];
  const nextPlan = generateNextTrainingDay(
    routines,
    workouts,
    'pawel-t2',
    'balanced',
    todayWorkout.id,
  );
  const snapshot = createProgressSnapshot(
    todayWorkout,
    workouts,
    routines,
    nextPlan,
    'Paweł',
  );

  return {
    profile: {
      id: 'pawel',
      name: 'Paweł',
      defaultUnit: 'kg',
      progressionStyle: 'balanced',
      lastCompletedRoutineId: 'pawel-t2',
      createdAt: SEED_CREATED_AT,
    },
    routines,
    workouts,
    nextPlan,
    customExercises: [],
    progressSnapshots: [snapshot],
  };
}

export function buildOliwiaProfileData(): ProfileData {
  const routines = buildOliwiaRoutines('oliwia');
  const nextPlan = generateNextTrainingDay(routines, [], '', 'balanced');

  return {
    profile: {
      id: 'oliwia',
      name: 'Oliwia',
      defaultUnit: 'kg',
      progressionStyle: 'balanced',
      lastCompletedRoutineId: '',
      createdAt: SEED_CREATED_AT,
    },
    routines,
    workouts: [],
    nextPlan,
    customExercises: [],
    progressSnapshots: [],
  };
}

export function buildOliwkaProfileData(): ProfileData {
  return buildOliwiaProfileData();
}
