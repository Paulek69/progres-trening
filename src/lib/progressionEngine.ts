import type {
  LoggedExercise,
  LoggedSet,
  NextPlan,
  NextPlanExercise,
  PersonalRecord,
  ProgressionRecommendation,
  ProgressionStyle,
  Routine,
  Workout,
} from '../types/workout';

export interface ParsedTempo {
  eccentric: number;
  pauseBottom: number;
  concentric: number;
  pauseTop: number;
  totalTutSec: number;
}

const DEFAULT_TEMPO: ParsedTempo = {
  eccentric: 2,
  pauseBottom: 0,
  concentric: 1,
  pauseTop: 0,
  totalTutSec: 3,
};

function parseTempoPart(token: string): number | null {
  const cleaned = token.trim().toLowerCase();
  if (cleaned === 'x') return 1;
  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.min(20, Math.round(parsed));
}

/** Parses tempo notations like "3-1-1-0", "3-1-1", "3 1 1", "3110", or "X". */
export function parseTempo(tempo: string): ParsedTempo {
  const trimmed = (tempo ?? '').trim();
  if (!trimmed) return { ...DEFAULT_TEMPO };

  if (/^x$/i.test(trimmed)) {
    return {
      eccentric: 1,
      pauseBottom: 0,
      concentric: 1,
      pauseTop: 0,
      totalTutSec: 2,
    };
  }

  let tokens: string[];
  if (/^[0-9xX]{3,4}$/.test(trimmed)) {
    tokens = trimmed.split('');
  } else {
    tokens = trimmed.split(/[\s\-–—/,.:]+/).filter(Boolean);
  }

  if (tokens.length < 3) {
    return { ...DEFAULT_TEMPO };
  }

  const eccentric = parseTempoPart(tokens[0]);
  const pauseBottom = parseTempoPart(tokens[1]);
  const concentric = parseTempoPart(tokens[2]);
  const pauseTop = tokens.length >= 4 ? parseTempoPart(tokens[3]) : 0;

  if (
    eccentric === null ||
    pauseBottom === null ||
    concentric === null ||
    pauseTop === null
  ) {
    return { ...DEFAULT_TEMPO };
  }

  return {
    eccentric,
    pauseBottom,
    concentric,
    pauseTop,
    totalTutSec: eccentric + pauseBottom + concentric + pauseTop,
  };
}

/** Rounds a weight cleanly to the configured increment step (minimum 0). */
export function roundToStep(value: number, step: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (!Number.isFinite(step) || step <= 0) {
    const clean = Math.round(value * 100) / 100;
    return clean === 0 ? 0 : clean;
  }

  const rounded = Math.round(value / step + 1e-12) * step;
  const clean = Number(Math.max(0, rounded).toFixed(4));
  return clean === 0 ? 0 : clean;
}

/** Estimates one-rep max using the Epley formula, rounded to 1 decimal place. */
export function estimate1RM(weightKg: number, reps: number): number {
  if (
    !Number.isFinite(weightKg) ||
    !Number.isFinite(reps) ||
    weightKg <= 0 ||
    reps <= 0
  ) {
    return 0;
  }
  if (reps === 1) {
    return Math.round(weightKg * 10) / 10;
  }
  return Math.round(weightKg * (1 + reps / 30) * 10) / 10;
}

function formatNumberPl(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const rounded = Math.round(safe * 100) / 100;
  const normalized = rounded === 0 ? 0 : rounded;
  return String(normalized).replace('.', ',');
}

/** Formats kilograms using Polish decimal comma notation (e.g. "82,5 kg"). */
export function formatKg(value: number): string {
  return `${formatNumberPl(value)} kg`;
}

function getWorkingSets(sets: LoggedSet[]): LoggedSet[] {
  return sets.filter((set) => set.completed && set.setType !== 'warmup');
}

function getBestSetE1rm(sets: LoggedSet[]): number {
  let best = 0;
  for (const set of sets) {
    const e1rm = estimate1RM(set.weightKg, set.reps);
    if (e1rm > best) best = e1rm;
  }
  return best;
}

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function formatRepsDelta(delta: number): string {
  return delta >= 0 ? `+${delta} powt.` : `${delta} powt.`;
}

function formatPolishSetSummary(set: LoggedSet): string {
  return `${formatKg(set.weightKg)} × ${set.reps} @ RIR ${formatNumberPl(set.rir)}`;
}

function pickRepresentativeSet(sets: LoggedSet[]): LoggedSet {
  return sets.reduce((best, current) => {
    if (current.weightKg > best.weightKg) return current;
    if (current.weightKg === best.weightKg && current.reps > best.reps) {
      return current;
    }
    return best;
  });
}

export interface ExerciseProgressionConfig {
  exerciseId: string;
  name: string;
  repRangeMin: number;
  repRangeMax: number;
  targetRir: number;
  tempo: string;
  weightStepKg: number;
}

/**
 * Computes the next-session double-progression recommendation.
 * Warmup sets are ignored. `previousExerciseHistory` should be ordered newest-first.
 */
export function computeExerciseProgression(
  config: ExerciseProgressionConfig,
  completedSets: LoggedSet[],
  previousExerciseHistory: LoggedExercise[],
  style: ProgressionStyle
): ProgressionRecommendation {
  const workingSets = getWorkingSets(completedSets);
  const repMin = Math.max(1, Math.round(config.repRangeMin));
  const repMax = Math.max(repMin, Math.round(config.repRangeMax));
  const targetTempo = parseTempo(config.tempo);
  const rawStep =
    Number.isFinite(config.weightStepKg) && config.weightStepKg > 0
      ? config.weightStepKg
      : 0;

  if (workingSets.length === 0) {
    return {
      action: 'hold',
      targetWeightKg: 0,
      targetReps: repMin,
      targetRir: config.targetRir,
      tempo: config.tempo,
      deltaLabel: 'Utrzymaj',
      reason:
        'Brak ukończonych serii roboczych — wykonaj serię bazową w zadanym zakresie powtórzeń i tempie.',
    };
  }

  const avgWeight = average(workingSets.map((s) => Math.max(0, s.weightKg)));
  const avgReps = average(workingSets.map((s) => Math.max(0, s.reps)));
  const roundedReps = Math.round(avgReps);
  const avgRir = average(workingSets.map((s) => Math.max(0, s.rir)));
  const isBodyweight = workingSets.every((s) => s.weightKg <= 0);
  const step = rawStep > 0 ? rawStep : isBodyweight ? 0 : 2.5;
  const baseWeight = isBodyweight ? 0 : roundToStep(avgWeight, step);

  // 1. Check tempo quality on explicitly logged non-empty tempo values.
  const explicitTempos = workingSets
    .map((s) => (s.tempo ?? '').trim())
    .filter((t) => t.length > 0);
  if (explicitTempos.length > 0 && targetTempo.eccentric >= 3) {
    const avgLoggedEccentric = average(
      explicitTempos.map((t) => parseTempo(t).eccentric)
    );
    if (avgLoggedEccentric <= targetTempo.eccentric - 2) {
      return {
        action: 'tempo_fix',
        targetWeightKg: baseWeight,
        targetReps: Math.max(repMin, Math.min(repMax, roundedReps || repMin)),
        targetRir: config.targetRir,
        tempo: config.tempo,
        deltaLabel: 'Popraw tempo',
        reason: `Faza opuszczania była zbyt szybka (${formatNumberPl(avgLoggedEccentric)} s zamiast ${targetTempo.eccentric} s). Zwolnij ekscentrykę do tempa ${config.tempo}, zanim dołożysz ciężar.`,
      };
    }
  }

  // 2. Bodyweight exercises progress strictly by reps, never negative weight or -10% deload.
  if (isBodyweight) {
    if (avgRir >= config.targetRir + 2) {
      const targetReps = Math.max(repMin, roundedReps + 2);
      return {
        action: 'increase_reps',
        targetWeightKg: 0,
        targetReps,
        targetRir: config.targetRir,
        tempo: config.tempo,
        deltaLabel: formatRepsDelta(Math.max(2, targetReps - roundedReps)),
        reason: `Bardzo duży zapas (RIR ${formatNumberPl(avgRir)} przy celu ${config.targetRir}) — dodaj powtórzenia z pełną kontrolą ruchu.`,
      };
    }
    if (avgRir >= config.targetRir) {
      const targetReps = Math.max(repMin, roundedReps + 1);
      return {
        action: 'increase_reps',
        targetWeightKg: 0,
        targetReps,
        targetRir: config.targetRir,
        tempo: config.tempo,
        deltaLabel: formatRepsDelta(Math.max(1, targetReps - roundedReps)),
        reason: `Solidna technika i zapas (RIR ${formatNumberPl(avgRir)}) — w kolejnej sesji dołóż powtórzenie.`,
      };
    }
    return {
      action: 'hold',
      targetWeightKg: 0,
      targetReps: Math.max(repMin, roundedReps),
      targetRir: config.targetRir,
      tempo: config.tempo,
      deltaLabel: 'Utrzymaj',
      reason: `Zapas niższy od docelowego (RIR ${formatNumberPl(avgRir)} vs ${config.targetRir}) — utrwal obecną liczbę powtórzeń w tempie ${config.tempo}.`,
    };
  }

  // 3. Plateau / accumulated fatigue across 3+ sessions (current + at least 2 prior).
  const prevWithWorkingSets = previousExerciseHistory
    .map((entry) => getWorkingSets(entry.sets))
    .filter((sets) => sets.length > 0);
  if (prevWithWorkingSets.length >= 2) {
    const prevTwo = prevWithWorkingSets.slice(0, 2);
    const bestPrevE1rm = Math.max(...prevTwo.map(getBestSetE1rm));
    const currentBestE1rm = getBestSetE1rm(workingSets);
    if (bestPrevE1rm > 0 && currentBestE1rm <= bestPrevE1rm && avgRir <= 1) {
      return {
        action: 'deload',
        targetWeightKg: roundToStep(avgWeight * 0.9, step),
        targetReps: Math.min(repMax, Math.max(repMin, roundedReps || repMin)),
        targetRir: 3,
        tempo: config.tempo,
        deltaLabel: 'Deload -10%',
        reason: `Brak poprawy szacowanego 1RM przez 3 sesje z rzędu przy niskim zapasie (RIR ${formatNumberPl(avgRir)}). Zrób lekką sesję regeneracyjną (-10%) i zostaw RIR 3.`,
      };
    }
  }

  // 4. Very large reserve (avgRir >= targetRir + 2).
  if (avgRir >= config.targetRir + 2) {
    const shouldJumpWeight =
      style === 'hypertrophy'
        ? avgReps >= repMax ||
          (avgRir >= config.targetRir + 3 && avgReps >= repMax - 1)
        : avgReps >= repMax - 1;

    if (shouldJumpWeight) {
      const nextWeight = roundToStep(baseWeight + step, step);
      return {
        action: 'increase_weight',
        targetWeightKg: nextWeight,
        targetReps: repMin,
        targetRir: config.targetRir,
        tempo: config.tempo,
        deltaLabel: `+${formatNumberPl(step)} kg`,
        reason: `Duży zapas (RIR ${formatNumberPl(avgRir)} przy celu ${config.targetRir}) — czas zwiększyć ciężar i wrócić do ${repMin} powtórzeń.`,
      };
    }

    const nextReps = Math.min(repMax, Math.max(repMin, roundedReps + 2));
    const delta = nextReps - roundedReps;
    if (delta > 0) {
      return {
        action: 'increase_reps',
        targetWeightKg: baseWeight,
        targetReps: nextReps,
        targetRir: config.targetRir,
        tempo: config.tempo,
        deltaLabel: formatRepsDelta(delta),
        reason:
          style === 'hypertrophy'
            ? `Duży zapas (RIR ${formatNumberPl(avgRir)}) — w stylu hipertroficznym najpierw domknij górę zakresu (${repMax} powt.), zanim dołożysz ciężar.`
            : `Duży zapas (RIR ${formatNumberPl(avgRir)}) — przyspiesz progresję i dołóż ${delta} powtórzenia przy tym samym ciężarze.`,
      };
    }
  }

  // 5. Top of rep range & style-aware weight jump threshold.
  const canIncreaseWeightStandard =
    avgReps >= repMax && avgRir >= config.targetRir;
  const canIncreaseWeightStrength =
    style === 'strength' &&
    ((avgReps >= repMax && avgRir >= Math.max(0, config.targetRir - 0.5)) ||
      (avgReps >= Math.max(repMin, repMax - 1) && avgRir >= config.targetRir));

  if (canIncreaseWeightStandard || canIncreaseWeightStrength) {
    const nextWeight = roundToStep(baseWeight + step, step);
    const styleNote =
      style === 'strength' && !canIncreaseWeightStandard
        ? 'Priorytet siły pozwala na szybsze dołożenie obciążenia — '
        : style === 'hypertrophy'
          ? 'Góra zakresu domknięta z czystym zapasem — '
          : 'Osiągnięta góra zakresu z wymaganym zapasem — ';
    return {
      action: 'increase_weight',
      targetWeightKg: nextWeight,
      targetReps: repMin,
      targetRir: config.targetRir,
      tempo: config.tempo,
      deltaLabel: `+${formatNumberPl(step)} kg`,
      reason: `${styleNote}zwiększ ciężar do ${formatKg(nextWeight)} i celuj w ${repMin} powtórzeń.`,
    };
  }

  // 6. Below repRangeMin with minimal reserve (grinder / too heavy).
  if (avgReps < repMin && avgRir <= 0.5) {
    if (baseWeight > step) {
      const reducedWeight = roundToStep(baseWeight - step, step);
      return {
        action: 'hold',
        targetWeightKg: reducedWeight,
        targetReps: repMin,
        targetRir: Math.max(config.targetRir, 1),
        tempo: config.tempo,
        deltaLabel: `-${formatNumberPl(step)} kg`,
        reason:
          'Ciężar był dziś bardzo wymagający (poniżej zakresu przy minimalnym zapasie). Bez presji — cofnij się o jeden krok i odbuduj pewne powtórzenia z dobrą techniką.',
      };
    }
    return {
      action: 'hold',
      targetWeightKg: baseWeight,
      targetReps: repMin,
      targetRir: Math.max(config.targetRir, 1),
      tempo: config.tempo,
      deltaLabel: 'Utrzymaj',
      reason:
        'Powtórzenia spadły poniżej zakresu przy niskim zapasie. Spokojnie zostań na obecnym ciężarze i daj sobie czas na adaptację.',
    };
  }

  // 7. Target zone: hold if too close to failure, otherwise build reps toward repMax.
  if (avgRir < config.targetRir - 0.5) {
    return {
      action: 'hold',
      targetWeightKg: baseWeight,
      targetReps: Math.max(repMin, Math.min(repMax, roundedReps || repMin)),
      targetRir: config.targetRir,
      tempo: config.tempo,
      deltaLabel: 'Utrzymaj',
      reason: `Zapas był mniejszy od celu (RIR ${formatNumberPl(avgRir)} vs ${config.targetRir}). Utrzymaj ciężar i powtórzenia, aż poprawisz kontrolę i zapas.`,
    };
  }

  if (avgReps < repMax) {
    const nextReps = Math.min(repMax, Math.max(repMin, roundedReps + 1));
    const delta = nextReps - roundedReps;
    if (delta > 0) {
      return {
        action: 'increase_reps',
        targetWeightKg: baseWeight,
        targetReps: nextReps,
        targetRir: config.targetRir,
        tempo: config.tempo,
        deltaLabel: formatRepsDelta(delta),
        reason: `Dobry wynik w docelowym zakresie (${roundedReps} powt., RIR ${formatNumberPl(avgRir)}). W następnym treningu dołóż ${delta === 1 ? '1 powtórzenie' : `${delta} powtórzenia`} na ${formatKg(baseWeight)}.`,
      };
    }
  }

  return {
    action: 'hold',
    targetWeightKg: baseWeight,
    targetReps: repMax,
    targetRir: config.targetRir,
    tempo: config.tempo,
    deltaLabel: 'Utrzymaj',
    reason: `Domknąłeś górę zakresu (${repMax} powt.), ale zapas (RIR ${formatNumberPl(avgRir)}) jest minimalnie poniżej celu ${config.targetRir}. Powtórz ten ciężar przed skokiem.`,
  };
}

interface ExerciseStats {
  exerciseName: string;
  maxWeight: number;
  maxE1rm: number;
  totalVolume: number;
}

function collectWorkoutExerciseStats(
  exercises: LoggedExercise[]
): Map<string, ExerciseStats> {
  const statsMap = new Map<string, ExerciseStats>();

  for (const exercise of exercises) {
    const workingSets = getWorkingSets(exercise.sets);
    if (workingSets.length === 0) continue;

    const existing = statsMap.get(exercise.exerciseId) ?? {
      exerciseName: exercise.name,
      maxWeight: 0,
      maxE1rm: 0,
      totalVolume: 0,
    };

    for (const set of workingSets) {
      const weight = Math.max(0, set.weightKg);
      const reps = Math.max(0, set.reps);
      if (weight > existing.maxWeight) existing.maxWeight = weight;
      const e1rm = estimate1RM(weight, reps);
      if (e1rm > existing.maxE1rm) existing.maxE1rm = e1rm;
      existing.totalVolume += weight * reps;
    }

    existing.totalVolume = Math.round(existing.totalVolume * 10) / 10;
    statsMap.set(exercise.exerciseId, existing);
  }

  return statsMap;
}

/** Detects new weight, estimated 1RM, and exercise-volume PRs against prior workouts. */
export function detectPersonalRecords(
  workout: Omit<Workout, 'personalRecords'>,
  previousWorkouts: Workout[]
): PersonalRecord[] {
  const historicalBest = new Map<
    string,
    { maxWeight: number; maxE1rm: number; maxVolume: number }
  >();

  for (const prev of previousWorkouts) {
    const prevStats = collectWorkoutExerciseStats(prev.exercises);
    for (const [exerciseId, stats] of prevStats.entries()) {
      const record = historicalBest.get(exerciseId) ?? {
        maxWeight: 0,
        maxE1rm: 0,
        maxVolume: 0,
      };
      if (stats.maxWeight > record.maxWeight) {
        record.maxWeight = stats.maxWeight;
      }
      if (stats.maxE1rm > record.maxE1rm) {
        record.maxE1rm = stats.maxE1rm;
      }
      if (stats.totalVolume > record.maxVolume) {
        record.maxVolume = stats.totalVolume;
      }
      historicalBest.set(exerciseId, record);
    }
  }

  const currentStats = collectWorkoutExerciseStats(workout.exercises);
  const prs: PersonalRecord[] = [];

  for (const [exerciseId, stats] of currentStats.entries()) {
    const prev = historicalBest.get(exerciseId);
    if (!prev) continue;

    if (prev.maxWeight > 0 && stats.maxWeight > prev.maxWeight) {
      prs.push({
        exerciseId,
        exerciseName: stats.exerciseName,
        type: 'weight',
        value: stats.maxWeight,
        previousValue: prev.maxWeight,
      });
    }
    if (prev.maxE1rm > 0 && stats.maxE1rm > prev.maxE1rm) {
      prs.push({
        exerciseId,
        exerciseName: stats.exerciseName,
        type: 'e1rm',
        value: stats.maxE1rm,
        previousValue: prev.maxE1rm,
      });
    }
    if (prev.maxVolume > 0 && stats.totalVolume > prev.maxVolume) {
      prs.push({
        exerciseId,
        exerciseName: stats.exerciseName,
        type: 'volume',
        value: stats.totalVolume,
        previousValue: prev.maxVolume,
      });
    }
  }

  return prs;
}

function buildSummaryNote(
  routineName: string,
  exercises: NextPlanExercise[]
): string {
  const counts = {
    increase_weight: 0,
    increase_reps: 0,
    tempo_fix: 0,
    deload: 0,
    hold: 0,
  };
  for (const ex of exercises) {
    counts[ex.action] += 1;
  }

  const parts: string[] = [];
  if (counts.increase_weight > 0) {
    parts.push(`+${counts.increase_weight} ciężar`);
  }
  if (counts.increase_reps > 0) {
    parts.push(`+${counts.increase_reps} powt.`);
  }
  if (counts.tempo_fix > 0) {
    parts.push(`${counts.tempo_fix} tempo`);
  }
  if (counts.deload > 0) {
    parts.push(`${counts.deload} deload`);
  }
  if (counts.hold > 0) {
    parts.push(`${counts.hold} utrzymaj`);
  }

  if (parts.length === 0) {
    return `Plan na ${routineName} gotowy.`;
  }
  return `Następny dzień: ${routineName} (${parts.join(', ')}).`;
}

function sortWorkoutsNewestFirst(workouts: Workout[]): Workout[] {
  return [...workouts].sort((a, b) => {
    const timeA = Date.parse(a.finishedAt) || 0;
    const timeB = Date.parse(b.finishedAt) || 0;
    return timeB - timeA;
  });
}

/** Computes live per-exercise progression targets for any specific routine against workout history. */
export function buildPlanForRoutine(
  routine: Routine,
  workouts: Workout[],
  style: ProgressionStyle,
  basedOnWorkoutId?: string
): NextPlan {
  const sortedWorkouts = sortWorkoutsNewestFirst(workouts);

  const planExercises: NextPlanExercise[] = routine.exercises.map(
    (exercise) => {
      const matchingHistory: LoggedExercise[] = [];
      for (const workout of sortedWorkouts) {
        const match = workout.exercises.find(
          (item) =>
            item.exerciseId === exercise.exerciseId &&
            getWorkingSets(item.sets).length > 0
        );
        if (match) matchingHistory.push(match);
      }

      if (matchingHistory.length === 0) {
        const startWeight = exercise.startingWeightKg ?? 0;
        return {
          exerciseId: exercise.exerciseId,
          name: exercise.name,
          muscleGroup: exercise.muscleGroup,
          targetSets: exercise.targetSets,
          targetWeightKg: startWeight,
          targetReps: exercise.repRangeMin,
          repRangeMin: exercise.repRangeMin,
          repRangeMax: exercise.repRangeMax,
          targetRir: exercise.targetRir,
          tempo: exercise.tempo,
          weightStepKg: exercise.weightStepKg,
          restSeconds: exercise.restSeconds,
          action: 'hold',
          deltaLabel: 'Start',
          reason:
            startWeight > 0
              ? 'Pierwszy trening — zacznij od podanego ciężaru z zapasem RIR.'
              : 'Pierwszy trening — wykonaj serię w tym zakresie, a AI wyliczy progres.',
          previousSummary: '',
        };
      }

      const [latest, ...older] = matchingHistory;
      const latestWorkingSets = getWorkingSets(latest.sets);
      const representativeSet = pickRepresentativeSet(latestWorkingSets);
      const previousSummary = formatPolishSetSummary(representativeSet);

      const recommendation = computeExerciseProgression(
        {
          exerciseId: exercise.exerciseId,
          name: exercise.name,
          repRangeMin: exercise.repRangeMin,
          repRangeMax: exercise.repRangeMax,
          targetRir: exercise.targetRir,
          tempo: exercise.tempo,
          weightStepKg: exercise.weightStepKg,
        },
        latest.sets,
        older,
        style
      );

      return {
        exerciseId: exercise.exerciseId,
        name: exercise.name,
        muscleGroup: exercise.muscleGroup,
        targetSets: exercise.targetSets,
        targetWeightKg: recommendation.targetWeightKg,
        targetReps: recommendation.targetReps,
        repRangeMin: exercise.repRangeMin,
        repRangeMax: exercise.repRangeMax,
        targetRir: recommendation.targetRir,
        tempo: recommendation.tempo,
        weightStepKg: exercise.weightStepKg,
        restSeconds: exercise.restSeconds,
        action: recommendation.action,
        deltaLabel: recommendation.deltaLabel,
        reason: recommendation.reason,
        previousSummary,
      };
    }
  );

  return {
    basedOnWorkoutId: basedOnWorkoutId ?? sortedWorkouts[0]?.id ?? '',
    routineId: routine.id,
    routineName: routine.name,
    splitGroup: routine.splitGroup,
    summaryNote: buildSummaryNote(routine.name, planExercises),
    exercises: planExercises,
    generatedAt: new Date().toISOString(),
  };
}

/** Generates the next routine in rotation with per-exercise progression targets. */
export function generateNextTrainingDay(
  routines: Routine[],
  workouts: Workout[],
  lastCompletedRoutineId: string,
  style: ProgressionStyle,
  basedOnWorkoutId?: string
): NextPlan | null {
  if (routines.length === 0) return null;

  const sortedRoutines = [...routines].sort(
    (a, b) => a.orderIndex - b.orderIndex
  );
  const lastIndex = sortedRoutines.findIndex(
    (routine) => routine.id === lastCompletedRoutineId
  );
  const nextIndex =
    lastIndex >= 0 ? (lastIndex + 1) % sortedRoutines.length : 0;
  const nextRoutine = sortedRoutines[nextIndex];

  return buildPlanForRoutine(nextRoutine, workouts, style, basedOnWorkoutId);
}
