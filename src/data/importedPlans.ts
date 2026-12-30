import { findExerciseById } from './exercises';
import {
  computeExerciseProgression,
  detectPersonalRecords,
  generateNextTrainingDay,
} from '../lib/progressionEngine';
import type {
  LoggedExercise,
  LoggedSet,
  MuscleGroup,
  ProfileData,
  Routine,
  RoutineExercise,
  Workout,
} from '../types/workout';

export const IMPORTED_SEED_VERSION = 2;

const SEED_CREATED_AT = '2026-12-07T10:00:00.000Z';

function rx(
  exerciseId: string,
  targetSets: number,
  repRangeMin: number,
  repRangeMax: number,
  targetRir: number,
  tempo: string,
  weightStepKg: number,
  restSeconds: number,
): RoutineExercise {
  const def = findExerciseById(exerciseId);
  if (!def) {
    throw new Error(`Nieznane ćwiczenie w planie: ${exerciseId}`);
  }
  return {
    exerciseId: def.id,
    name: def.name,
    muscleGroup: def.muscleGroup,
    targetSets,
    repRangeMin,
    repRangeMax,
    targetRir,
    tempo,
    weightStepKg,
    restSeconds,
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
        rx('leg-press', 3, 8, 10, 2, '3-1-1-0', 5, 165),
        rx('leg-curl', 3, 10, 12, 2, '3-0-1-1', 2.5, 90),
        rx('single-arm-cable-row', 3, 10, 12, 2, '2-1-1-1', 2.5, 60),
        rx('hip-adduction-machine', 3, 12, 15, 1, '2-1-1-1', 2.5, 15),
        rx('hip-abduction-machine', 3, 12, 15, 1, '2-1-1-1', 2.5, 75),
        rx('reverse-crunch', 3, 10, 15, 2, '2-1-1-1', 0, 60),
      ],
      createdAt: SEED_CREATED_AT,
      updatedAt: SEED_CREATED_AT,
    },
    {
      id: `${idPrefix}-t2`,
      name: 'Trening 2 – Barki/Obojczyk + Góra + Brzuch + Interwały',
      splitGroup,
      orderIndex: 1,
      notes:
        'Blok na barki i obojczyk: leżenie na boku wyciskanie hantla (3×12–15), Head pull / Face pull w wykroku na gumie (3×12–15), klęk podparty odbijanie (2–3×6–8/kier.), pulsowanie przy ścianie (3×5).\nSuperseria 2a/2b: na jednej ławce skośnej (z brzucha na plecy).\nSuperseria 3a/3b: Biceps + Triceps na wyciągu.\nInterwały na rowerku: 30 s mocno / 30 s lekko (docelowo 40 s / 20 s).',
      exercises: [
        rx('shoulder-clavicle-block', 3, 12, 15, 2, '2-1-1-1', 0, 60),
        rx('chest-supported-row', 3, 10, 12, 2, '2-1-1-1', 2, 15),
        rx('incline-bench-dumbbell', 3, 10, 12, 2, '3-1-1-0', 2, 90),
        rx('cable-curl', 3, 10, 12, 2, '2-0-1-1', 2.5, 15),
        rx('tricep-pushdown-cable', 3, 10, 12, 2, '2-0-1-1', 2.5, 75),
        rx('hollow-body-hold', 3, 25, 35, 2, '1-0-1-0', 0, 60),
        rx('stationary-bike-intervals', 1, 11, 15, 2, '1-0-1-0', 0, 60),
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
        'Rozgrzewka przed dniami nóg: 90/90 Hip Lift z piłką (2×5 wydechów), zginacze bioder (2×30–45 s/str.), Dead bug (2×10/str.), Glute Bridge z piłką (2×15), obwód z gumami.\nŚciąganie drążka zaczynaj od symetrycznego ściągnięcia łopatek w dół.\nJeśli w Copenhagen Plank czuć obojczyk, zamień na Adductor Squeeze z piłką (3×20–30 s).',
      exercises: [
        rx('bulgarian-split-squat', 3, 8, 10, 2, '3-1-1-0', 2, 90),
        rx('nordic-ball-curl', 3, 10, 12, 2, '3-1-1-1', 0, 75),
        rx('one-leg-hip-thrust', 3, 10, 12, 2, '2-0-1-2', 2, 90),
        rx('lat-pulldown', 3, 10, 12, 2, '2-1-1-1', 2.5, 90),
        rx('copenhagen-plank', 3, 15, 40, 2, '1-0-1-0', 0, 60),
      ],
      createdAt: SEED_CREATED_AT,
      updatedAt: SEED_CREATED_AT,
    },
  ];
}

export function buildOliwkaRoutines(idPrefix = 'oliwka'): Routine[] {
  const splitGroup = 'Plan Oliwki (Pośladek, Podciąganie, Core)';
  return [
    {
      id: `${idPrefix}-t1`,
      name: 'Trening 1 – Pośladek, tył uda, podciąganie, core',
      splitGroup,
      orderIndex: 0,
      notes:
        'Rozgrzewka: Dead bug 2×10/str. (lędźwia dociśnięte do podłogi) + Glute Bridge z piłką między kolanami 2×15 (2 s pauzy na górze).\nObwód 4a–4c (Clamshells + odwodzenie bok + tył) wykonuj jedno po drugim na obie nogi, następnie 60–90 s przerwy.',
      exercises: [
        rx('rdl-barbell', 3, 10, 10, 2, '3-1-1-1', 2.5, 90),
        rx('bulgarian-split-squat', 3, 8, 10, 2, '2-0-X-1', 1, 90),
        rx('negative-pull-up', 3, 3, 6, 2, '4-0-1-1', 0, 90),
        rx('band-clamshells', 3, 12, 15, 2, '2-1-1-1', 0, 15),
        rx('band-side-abduction', 3, 12, 15, 2, '2-1-1-1', 0, 15),
        rx('band-rear-kickback', 3, 12, 15, 2, '2-1-1-1', 0, 75),
        rx('plank', 3, 30, 60, 2, '1-0-1-0', 0, 60),
      ],
      createdAt: SEED_CREATED_AT,
      updatedAt: SEED_CREATED_AT,
    },
    {
      id: `${idPrefix}-t2`,
      name: 'Trening 2 – Martwy ciąg sumo, suwnica, pośladek, góra, core',
      splitGroup,
      orderIndex: 1,
      notes:
        'Rozgrzewka: Dead bug 2×10/str. + Glute Bridge z piłką 2×15 (2 s pauzy).\nSuperseria 4a/4b: Ściąganie drążka + OHP hantlami, następnie 60–90 s przerwy.\nSuwnica: stopy wyżej i nieco szerzej (akcent pośladek).',
      exercises: [
        rx('sumo-deadlift', 4, 6, 10, 2, '2-1-X-1', 2.5, 120),
        rx('leg-press', 3, 10, 10, 2, '3-0-1-0', 5, 90),
        rx('hip-thrust-barbell', 3, 10, 10, 2, '2-0-1-1', 5, 90),
        rx('lat-pulldown', 3, 10, 12, 2, '2-1-1-1', 2.5, 15),
        rx('shoulder-press-dumbbell', 3, 10, 12, 2, '2-0-1-0', 1, 75),
        rx('hanging-leg-raise', 3, 8, 15, 2, '2-1-1-0', 0, 60),
      ],
      createdAt: SEED_CREATED_AT,
      updatedAt: SEED_CREATED_AT,
    },
  ];
}

interface RawSetSpec {
  count: number;
  weightKg: number;
  reps: number;
  rir: number;
}

interface RawExerciseSpec {
  exerciseId: string;
  sets: RawSetSpec[];
}

interface RawWorkoutSpec {
  id: string;
  routineId: string;
  dateIso: string;
  durationSeconds: number;
  notes: string;
  exercises: RawExerciseSpec[];
}

function buildWorkoutsChronologically(
  routines: Routine[],
  specs: RawWorkoutSpec[],
): Workout[] {
  const routineMap = new Map(routines.map((r) => [r.id, r]));
  const builtChronological: Workout[] = [];

  for (const spec of specs) {
    const routine = routineMap.get(spec.routineId);
    if (!routine) continue;

    const exercises: LoggedExercise[] = spec.exercises.map((rawEx, exIdx) => {
      const rxCfg = routine.exercises.find((e) => e.exerciseId === rawEx.exerciseId);
      const def = findExerciseById(rawEx.exerciseId);
      const name = rxCfg?.name ?? def?.name ?? rawEx.exerciseId;
      const muscleGroup: MuscleGroup =
        rxCfg?.muscleGroup ?? def?.muscleGroup ?? 'Inne';
      const tempo = rxCfg?.tempo ?? def?.defaultTempo ?? '2-0-1-0';
      const repRangeMin = rxCfg?.repRangeMin ?? def?.defaultRepMin ?? 8;
      const repRangeMax = rxCfg?.repRangeMax ?? def?.defaultRepMax ?? 12;
      const targetRir = rxCfg?.targetRir ?? def?.defaultRir ?? 2;
      const weightStepKg = rxCfg?.weightStepKg ?? def?.weightStepKg ?? 2.5;
      const restSeconds = rxCfg?.restSeconds ?? def?.defaultRestSeconds ?? 90;

      const sets: LoggedSet[] = [];
      let setNumber = 1;
      for (const group of rawEx.sets) {
        for (let i = 0; i < group.count; i += 1) {
          sets.push({
            id: `${spec.id}-e${exIdx}-s${setNumber}`,
            setNumber,
            weightKg: group.weightKg,
            reps: group.reps,
            rir: group.rir,
            tempo,
            setType: 'normal',
            completed: true,
          });
          setNumber += 1;
        }
      }

      const priorHistory: LoggedExercise[] = [];
      for (let wIdx = builtChronological.length - 1; wIdx >= 0; wIdx -= 1) {
        const match = builtChronological[wIdx].exercises.find(
          (e) => e.exerciseId === rawEx.exerciseId,
        );
        if (match) priorHistory.push(match);
      }

      const nextPrescription = computeExerciseProgression(
        {
          exerciseId: rawEx.exerciseId,
          name,
          repRangeMin,
          repRangeMax,
          targetRir,
          tempo,
          weightStepKg,
        },
        sets,
        priorHistory,
        'balanced',
      );

      return {
        id: `${spec.id}-ex-${exIdx}`,
        exerciseId: rawEx.exerciseId,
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
    });

    let totalVolumeKg = 0;
    let totalSets = 0;
    let totalReps = 0;
    for (const ex of exercises) {
      for (const s of ex.sets) {
        if (!s.completed || s.setType === 'warmup') continue;
        totalSets += 1;
        totalReps += s.reps;
        totalVolumeKg += s.weightKg * s.reps;
      }
    }

    const startedMs = new Date(spec.dateIso).getTime();
    const finishedAt = new Date(startedMs + spec.durationSeconds * 1000).toISOString();

    const baseWorkout: Omit<Workout, 'personalRecords'> = {
      id: spec.id,
      routineId: routine.id,
      routineName: routine.name,
      startedAt: spec.dateIso,
      finishedAt,
      durationSeconds: spec.durationSeconds,
      totalVolumeKg: Math.round(totalVolumeKg * 10) / 10,
      totalSets,
      totalReps,
      notes: spec.notes,
      exercises,
    };

    const personalRecords = detectPersonalRecords(baseWorkout, builtChronological);
    builtChronological.push({
      ...baseWorkout,
      personalRecords,
    });
  }

  return builtChronological.reverse();
}

export function buildPawelProfileData(): ProfileData {
  const routines = buildPawelRoutines('pawel');
  const workouts = buildWorkoutsChronologically(routines, [
    {
      id: 'pawel-w1-t1',
      routineId: 'pawel-t1',
      dateIso: '2026-12-07T17:00:00.000Z',
      durationSeconds: 3300,
      notes: 'Tydzień 1 – Dół A + Góra + Brzuch (zaimportowane z arkusza)',
      exercises: [
        {
          exerciseId: 'leg-press',
          sets: [
            { count: 2, weightKg: 80, reps: 8, rir: 2 },
            { count: 1, weightKg: 90, reps: 8, rir: 2 },
          ],
        },
        {
          exerciseId: 'leg-curl',
          sets: [
            { count: 2, weightKg: 35, reps: 10, rir: 1 },
            { count: 1, weightKg: 35, reps: 8, rir: 1 },
          ],
        },
        {
          exerciseId: 'hip-adduction-machine',
          sets: [{ count: 3, weightKg: 30, reps: 12, rir: 1 }],
        },
        {
          exerciseId: 'hip-abduction-machine',
          sets: [{ count: 3, weightKg: 37.5, reps: 12, rir: 1 }],
        },
        {
          exerciseId: 'reverse-crunch',
          sets: [{ count: 3, weightKg: 0, reps: 8, rir: 2 }],
        },
      ],
    },
    {
      id: 'pawel-w1-t2',
      routineId: 'pawel-t2',
      dateIso: '2026-12-09T17:00:00.000Z',
      durationSeconds: 3200,
      notes: 'Tydzień 1 – 11 min interwałów, 5 km',
      exercises: [
        {
          exerciseId: 'shoulder-clavicle-block',
          sets: [{ count: 3, weightKg: 0, reps: 12, rir: 2 }],
        },
        {
          exerciseId: 'cable-curl',
          sets: [{ count: 3, weightKg: 15, reps: 10, rir: 2 }],
        },
        {
          exerciseId: 'tricep-pushdown-cable',
          sets: [
            { count: 2, weightKg: 15, reps: 10, rir: 2 },
            { count: 1, weightKg: 15, reps: 8, rir: 2 },
          ],
        },
        {
          exerciseId: 'hollow-body-hold',
          sets: [{ count: 3, weightKg: 0, reps: 25, rir: 2 }],
        },
        {
          exerciseId: 'stationary-bike-intervals',
          sets: [{ count: 1, weightKg: 0, reps: 11, rir: 2 }],
        },
      ],
    },
    {
      id: 'pawel-w1-t3',
      routineId: 'pawel-t3',
      dateIso: '2026-12-11T17:00:00.000Z',
      durationSeconds: 3100,
      notes: 'Tydzień 1 – Dół B + Góra (zaimportowane z arkusza)',
      exercises: [
        {
          exerciseId: 'bulgarian-split-squat',
          sets: [{ count: 3, weightKg: 10, reps: 6, rir: 2 }],
        },
        {
          exerciseId: 'nordic-ball-curl',
          sets: [{ count: 3, weightKg: 0, reps: 10, rir: 2 }],
        },
        {
          exerciseId: 'one-leg-hip-thrust',
          sets: [{ count: 4, weightKg: 6, reps: 5, rir: 2 }],
        },
      ],
    },
    {
      id: 'pawel-w2-t1',
      routineId: 'pawel-t1',
      dateIso: '2026-12-14T17:00:00.000Z',
      durationSeconds: 3300,
      notes: 'Tydzień 2 – Dół A + Góra + Brzuch (zaimportowane z arkusza)',
      exercises: [
        {
          exerciseId: 'leg-press',
          sets: [{ count: 4, weightKg: 90, reps: 8, rir: 2 }],
        },
        {
          exerciseId: 'hip-adduction-machine',
          sets: [{ count: 3, weightKg: 32.5, reps: 11, rir: 1 }],
        },
        {
          exerciseId: 'hip-abduction-machine',
          sets: [{ count: 3, weightKg: 37.5, reps: 13, rir: 1 }],
        },
        {
          exerciseId: 'reverse-crunch',
          sets: [{ count: 3, weightKg: 0, reps: 8, rir: 2 }],
        },
      ],
    },
    {
      id: 'pawel-w2-t2',
      routineId: 'pawel-t2',
      dateIso: '2026-12-16T17:00:00.000Z',
      durationSeconds: 3200,
      notes: 'Tydzień 2 – 11 min interwałów, 5 km',
      exercises: [
        {
          exerciseId: 'cable-curl',
          sets: [{ count: 3, weightKg: 24, reps: 10, rir: 2 }],
        },
        {
          exerciseId: 'tricep-pushdown-cable',
          sets: [{ count: 3, weightKg: 24, reps: 10, rir: 2 }],
        },
        {
          exerciseId: 'hollow-body-hold',
          sets: [{ count: 3, weightKg: 0, reps: 25, rir: 2 }],
        },
        {
          exerciseId: 'stationary-bike-intervals',
          sets: [{ count: 1, weightKg: 0, reps: 11, rir: 2 }],
        },
      ],
    },
    {
      id: 'pawel-w2-t3',
      routineId: 'pawel-t3',
      dateIso: '2026-12-18T17:00:00.000Z',
      durationSeconds: 2700,
      notes: 'Tydzień 2 – Dół B + Góra (zaimportowane z arkusza)',
      exercises: [
        {
          exerciseId: 'bulgarian-split-squat',
          sets: [{ count: 3, weightKg: 10, reps: 7, rir: 2 }],
        },
      ],
    },
    {
      id: 'pawel-w3-t1',
      routineId: 'pawel-t1',
      dateIso: '2026-12-21T17:00:00.000Z',
      durationSeconds: 3000,
      notes: 'Tydzień 3 – 4×8–10 RIR 1–2; Seated Leg Curl: nie było maszyny',
      exercises: [
        {
          exerciseId: 'leg-press',
          sets: [{ count: 4, weightKg: 90, reps: 9, rir: 2 }],
        },
      ],
    },
    {
      id: 'pawel-w3-t2',
      routineId: 'pawel-t2',
      dateIso: '2026-12-23T17:00:00.000Z',
      durationSeconds: 3100,
      notes: 'Tydzień 3 – częściowy zapis z arkusza (superseria skośna + ręce)',
      exercises: [
        {
          exerciseId: 'chest-supported-row',
          sets: [{ count: 3, weightKg: 10, reps: 12, rir: 2 }],
        },
        {
          exerciseId: 'incline-bench-dumbbell',
          sets: [{ count: 3, weightKg: 10, reps: 12, rir: 2 }],
        },
        {
          exerciseId: 'cable-curl',
          sets: [{ count: 3, weightKg: 24, reps: 10, rir: 1 }],
        },
        {
          exerciseId: 'tricep-pushdown-cable',
          sets: [{ count: 3, weightKg: 24, reps: 10, rir: 1 }],
        },
        {
          exerciseId: 'hollow-body-hold',
          sets: [{ count: 1, weightKg: 0, reps: 20, rir: 2 }],
        },
      ],
    },
    {
      id: 'pawel-w3-t3',
      routineId: 'pawel-t3',
      dateIso: '2026-12-25T17:00:00.000Z',
      durationSeconds: 3000,
      notes: 'Tydzień 3 – częściowy zapis z arkusza',
      exercises: [
        {
          exerciseId: 'bulgarian-split-squat',
          sets: [{ count: 3, weightKg: 10, reps: 8, rir: 1 }],
        },
        {
          exerciseId: 'nordic-ball-curl',
          sets: [{ count: 3, weightKg: 0, reps: 6, rir: 2 }],
        },
        {
          exerciseId: 'one-leg-hip-thrust',
          sets: [{ count: 3, weightKg: 6, reps: 6, rir: 2 }],
        },
        {
          exerciseId: 'copenhagen-plank',
          sets: [{ count: 3, weightKg: 0, reps: 25, rir: 2 }],
        },
      ],
    },
  ]);

  const nextPlan = generateNextTrainingDay(
    routines,
    workouts,
    'pawel-t1',
    'balanced',
    'pawel-w3-t1',
  );

  return {
    profile: {
      id: 'pawel',
      name: 'Paweł',
      defaultUnit: 'kg',
      progressionStyle: 'balanced',
      lastCompletedRoutineId: 'pawel-t1',
      createdAt: SEED_CREATED_AT,
    },
    routines,
    workouts,
    nextPlan,
    customExercises: [],
  };
}

export function buildOliwkaProfileData(): ProfileData {
  const routines = buildOliwkaRoutines('oliwka');
  const workouts = buildWorkoutsChronologically(routines, [
    {
      id: 'oliwka-w1-t1',
      routineId: 'oliwka-t1',
      dateIso: '2026-12-08T17:00:00.000Z',
      durationSeconds: 3000,
      notes: 'Tydzień 1 – Pośladek, tył uda, podciąganie, core',
      exercises: [
        {
          exerciseId: 'rdl-barbell',
          sets: [{ count: 3, weightKg: 10, reps: 10, rir: 2 }],
        },
        {
          exerciseId: 'bulgarian-split-squat',
          sets: [{ count: 3, weightKg: 5, reps: 8, rir: 2 }],
        },
        {
          exerciseId: 'negative-pull-up',
          sets: [{ count: 3, weightKg: 0, reps: 3, rir: 2 }],
        },
        {
          exerciseId: 'band-clamshells',
          sets: [{ count: 3, weightKg: 0, reps: 12, rir: 2 }],
        },
        {
          exerciseId: 'band-side-abduction',
          sets: [{ count: 3, weightKg: 0, reps: 12, rir: 2 }],
        },
        {
          exerciseId: 'band-rear-kickback',
          sets: [{ count: 3, weightKg: 0, reps: 12, rir: 2 }],
        },
        {
          exerciseId: 'plank',
          sets: [{ count: 3, weightKg: 0, reps: 45, rir: 2 }],
        },
      ],
    },
    {
      id: 'oliwka-w1-t2',
      routineId: 'oliwka-t2',
      dateIso: '2026-12-11T17:00:00.000Z',
      durationSeconds: 3100,
      notes: 'Tydzień 1 – Sumo, suwnica, pośladek, góra, core',
      exercises: [
        {
          exerciseId: 'sumo-deadlift',
          sets: [{ count: 4, weightKg: 24, reps: 10, rir: 2 }],
        },
        {
          exerciseId: 'leg-press',
          sets: [
            { count: 2, weightKg: 70, reps: 10, rir: 2 },
            { count: 1, weightKg: 80, reps: 10, rir: 2 },
          ],
        },
        {
          exerciseId: 'hip-thrust-barbell',
          sets: [{ count: 3, weightKg: 40, reps: 10, rir: 2 }],
        },
        {
          exerciseId: 'lat-pulldown',
          sets: [{ count: 3, weightKg: 20, reps: 10, rir: 2 }],
        },
        {
          exerciseId: 'shoulder-press-dumbbell',
          sets: [{ count: 3, weightKg: 4, reps: 10, rir: 2 }],
        },
        {
          exerciseId: 'hanging-leg-raise',
          sets: [{ count: 3, weightKg: 0, reps: 8, rir: 2 }],
        },
      ],
    },
    {
      id: 'oliwka-w2-t1',
      routineId: 'oliwka-t1',
      dateIso: '2026-12-15T17:00:00.000Z',
      durationSeconds: 3000,
      notes: 'Tydzień 2 – RDL 9 kg na rękę (18 kg łącznie)',
      exercises: [
        {
          exerciseId: 'rdl-barbell',
          sets: [{ count: 3, weightKg: 18, reps: 10, rir: 2 }],
        },
        {
          exerciseId: 'bulgarian-split-squat',
          sets: [{ count: 3, weightKg: 6, reps: 9, rir: 2 }],
        },
        {
          exerciseId: 'negative-pull-up',
          sets: [{ count: 3, weightKg: 0, reps: 4, rir: 2 }],
        },
        {
          exerciseId: 'band-clamshells',
          sets: [{ count: 3, weightKg: 0, reps: 12, rir: 2 }],
        },
        {
          exerciseId: 'band-side-abduction',
          sets: [{ count: 3, weightKg: 0, reps: 12, rir: 2 }],
        },
        {
          exerciseId: 'band-rear-kickback',
          sets: [{ count: 3, weightKg: 0, reps: 12, rir: 2 }],
        },
        {
          exerciseId: 'plank',
          sets: [{ count: 3, weightKg: 0, reps: 60, rir: 2 }],
        },
      ],
    },
    {
      id: 'oliwka-w2-t2',
      routineId: 'oliwka-t2',
      dateIso: '2026-12-18T17:00:00.000Z',
      durationSeconds: 3100,
      notes: 'Tydzień 2 – Sumo, suwnica, pośladek, góra, core',
      exercises: [
        {
          exerciseId: 'sumo-deadlift',
          sets: [{ count: 4, weightKg: 26, reps: 10, rir: 2 }],
        },
        {
          exerciseId: 'leg-press',
          sets: [{ count: 3, weightKg: 80, reps: 10, rir: 2 }],
        },
        {
          exerciseId: 'hip-thrust-barbell',
          sets: [{ count: 3, weightKg: 50, reps: 10, rir: 2 }],
        },
        {
          exerciseId: 'lat-pulldown',
          sets: [
            { count: 2, weightKg: 25, reps: 10, rir: 2 },
            { count: 1, weightKg: 25, reps: 8, rir: 2 },
          ],
        },
        {
          exerciseId: 'shoulder-press-dumbbell',
          sets: [{ count: 3, weightKg: 4, reps: 11, rir: 2 }],
        },
        {
          exerciseId: 'hanging-leg-raise',
          sets: [{ count: 3, weightKg: 0, reps: 5, rir: 2 }],
        },
      ],
    },
    {
      id: 'oliwka-w3-t1',
      routineId: 'oliwka-t1',
      dateIso: '2026-12-21T17:00:00.000Z',
      durationSeconds: 3000,
      notes: 'Tydzień 3 – Pośladek, tył uda, podciąganie, core',
      exercises: [
        {
          exerciseId: 'rdl-barbell',
          sets: [{ count: 3, weightKg: 30, reps: 10, rir: 2 }],
        },
        {
          exerciseId: 'bulgarian-split-squat',
          sets: [{ count: 3, weightKg: 7, reps: 10, rir: 2 }],
        },
        {
          exerciseId: 'negative-pull-up',
          sets: [{ count: 3, weightKg: 0, reps: 5, rir: 2 }],
        },
        {
          exerciseId: 'band-clamshells',
          sets: [{ count: 3, weightKg: 0, reps: 10, rir: 2 }],
        },
        {
          exerciseId: 'band-side-abduction',
          sets: [{ count: 3, weightKg: 0, reps: 10, rir: 2 }],
        },
        {
          exerciseId: 'band-rear-kickback',
          sets: [{ count: 3, weightKg: 0, reps: 10, rir: 2 }],
        },
        {
          exerciseId: 'plank',
          sets: [{ count: 3, weightKg: 0, reps: 65, rir: 2 }],
        },
      ],
    },
  ]);

  const nextPlan = generateNextTrainingDay(
    routines,
    workouts,
    'oliwka-t1',
    'balanced',
    'oliwka-w3-t1',
  );

  return {
    profile: {
      id: 'oliwka',
      name: 'Oliwka',
      defaultUnit: 'kg',
      progressionStyle: 'balanced',
      lastCompletedRoutineId: 'oliwka-t1',
      createdAt: SEED_CREATED_AT,
    },
    routines,
    workouts,
    nextPlan,
    customExercises: [],
  };
}
