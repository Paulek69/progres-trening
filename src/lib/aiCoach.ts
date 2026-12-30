import { estimate1RM, formatKg, parseTempo } from './progressionEngine';
import type {
  ExerciseProgressSummary,
  MuscleGroup,
  NextPlan,
  ProgressSnapshot,
  ProgressTrend,
  Routine,
  Workout,
} from '../types/workout';

export interface AIProgressReport {
  trend: ProgressTrend;
  trendLabel: string;
  totalWorkouts: number;
  planTargetWorkouts: number;
  workoutsLast7Days: number;
  strengthChangePercent: number;
  avgRir: number | null;
  headline: string;
  insights: string[];
  topExercises: ExerciseProgressSummary[];
}

const EXERCISE_TIPS: Record<string, string> = {
  'leg-press':
    'Stopy niżej dla większej pracy czworogłowych lub wyżej i szerzej dla pośladków. Nie odrywaj dolnych pleców od oparcia na dole.',
  'leg-curl':
    'Trzymaj biodra dociśnięte do siedziska, płynnie opuszczaj ciężar bez odbijania.',
  'single-arm-cable-row':
    'Zaczynaj zawsze od słabszej strony. Najpierw ściągnij łopatkę w dół i do kręgosłupa, potem ciągnij łokieć.',
  'hip-adduction-machine':
    'Superseria 4a: pełny kontrolowany ruch, 1 s pauzy w spięciu. Bez przerwy przejdź do odwodzenia.',
  'hip-abduction-machine':
    'Superseria 4b: nie kołysz tułowiem, pracuj wyłącznie z biodra i kontroluj powrót.',
  'reverse-crunch':
    'Podwijaj miednicę i unoś kość ogonową z maty. Bez zamachu nogami — napięty brzuch przez cały ruch.',
  'shoulder-clavicle-block':
    'Blok fizjo: 1) leżenie na boku wyciskanie hantla (3×12–15), 2) Head/Face pull z gumą w wykroku (3×12–15), 3) klęk podparty odbijanie (2–3×6–8/kier.), 4) pulsowanie przy ścianie (3×5).',
  'chest-supported-row':
    'Superseria 2a na ławce skośnej: klatka przyklejona do oparcia, łokcie prowadź blisko tułowia i zatrzymaj na górze.',
  'incline-bench-dumbbell':
    'Superseria 2b: powolne opuszczanie 3 s z pełną kontrolą. Jeśli czujesz kłucie w obojczyku, skróć lekko zakres.',
  'cable-curl':
    'Superseria 3a: łokcie nieruchomo przy bokach, płynne opuszczanie do pełnego wyprostu.',
  'tricep-pushdown-cable':
    'Superseria 3b: barki w dole, łokcie przy żebrach — pracują same przedramiona.',
  'hollow-body-hold':
    'Lędźwia cały czas dociśnięte do maty. Wpisuj liczbę sekund jako powtórzenia.',
  'stationary-bike-intervals':
    'Interwały: 30 s mocno / 30 s lekko (docelowo 40 s / 20 s). Wpisuj czas w minutach jako powtórzenia.',
  'bulgarian-split-squat':
    'Tułów lekko pochylony do przodu (mocniejszy pośladek). Pilnuj stabilnego kolana nad stopą.',
  'nordic-ball-curl':
    'Utrzymaj biodra wysoko w linii z tułowiem i kontroluj fazę prostowania nóg na piłce.',
  'one-leg-hip-thrust':
    'Broda delikatnie przy klatce, pełne dopięcie pośladka u góry z 2 s pauzą bez wyginania lędźwi.',
  'lat-pulldown':
    'Zacznij ruch od symetrycznego ściągnięcia obu łopatek w dół. Nie szarp ciężaru z samych rąk.',
  'copenhagen-plank':
    'Wersja na małej dźwigni (kolano na ławce). Jeśli czuć obojczyk, zamień na ściskanie piłki między kolanami (Adductor Squeeze 3×20–30 s).',
  'rdl-barbell':
    'Cofaj biodra jak najdalej do tyłu przy prostych plecach. Ciężar prowadź blisko nóg i poczuj rozciągnięcie tyłu uda.',
  'negative-pull-up':
    'Wejdź nad drążek z podwyższenia i opuszczaj się wolno przez 4–5 sekund do pełnego zwisu.',
  'band-clamshells':
    'Obwód 4a: biodra nieruchomo, otwieraj kolano do góry z mocnym spięciem pośladka.',
  'band-side-abduction':
    'Obwód 4b: guma na kostkach, wyprostowany tułów, ruch wyłącznie z biodra.',
  'band-rear-kickback':
    'Obwód 4c: guma na kostkach, unoś nogę w tył bez wyginania dolnych pleców.',
  'sumo-deadlift':
    'Szeroki rozstaw stóp, palce lekko na zewnątrz, plecy proste. Jeśli małe talerze są za nisko, podłóż stepy lub użyj kettla.',
  'hip-thrust-barbell':
    'Łopatki stabilnie na ławce, stopy tak, by u góry piszczele były pionowo. 1 s mocnego spięcia pośladka.',
  'shoulder-press-dumbbell':
    'Łokcie lekko przed linią barków, żebra w dole bez odchylania pleców.',
  'hanging-leg-raise':
    'W górnej fazie podwijaj miednicę pod siebie — wtedy pracuje brzuch, a nie same zginacze bioder.',
  plank:
    'Pośladki i brzuch napięte, lędźwia neutralnie. Wpisuj sekundy jako powtórzenia.',
};

export function getExerciseTechniqueTip(
  exerciseId: string,
  tempo: string,
  routineNotes?: string,
): { tip: string; tempoGuide: string } {
  const parsed = parseTempo(tempo);
  const tempoGuide = `${parsed.eccentric} s dół · ${parsed.pauseBottom} s pauza · ${parsed.concentric} s góra · ${parsed.pauseTop} s góra`;
  const specific = EXERCISE_TIPS[exerciseId];
  const fallback =
    routineNotes?.trim().split('\n')[0] ||
    'Pełna kontrola fazy opuszczania, stałe tempo i zatrzymanie serii z zadanym zapasem powtórzeń.';

  return {
    tip: specific ?? fallback,
    tempoGuide,
  };
}

function formatPct(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  const formatted = rounded.toFixed(1).replace('.', ',').replace(',0', '');
  if (rounded > 0) return `+${formatted}%`;
  return `${formatted}%`;
}

function formatNumberPl(value: number): string {
  return value.toFixed(1).replace('.', ',').replace(',0', '');
}

function computeAvgRir(workouts: Workout[]): number | null {
  let sum = 0;
  let count = 0;
  for (const workout of workouts) {
    for (const exercise of workout.exercises) {
      for (const set of exercise.sets) {
        if (!set.completed || set.setType === 'warmup') continue;
        sum += set.rir;
        count += 1;
      }
    }
  }
  if (count === 0) return null;
  return Math.round((sum / count) * 10) / 10;
}

export function analyzeProfileProgress(
  workouts: Workout[],
  routines: Routine[],
  nextPlan: NextPlan | null,
  profileName: string,
): AIProgressReport {
  const planTargetWorkouts = routines.length > 0 ? Math.max(16, routines.length * 8) : 24;

  if (workouts.length === 0) {
    return {
      trend: 'start',
      trendLabel: 'Czysty start',
      totalWorkouts: 0,
      planTargetWorkouts,
      workoutsLast7Days: 0,
      strengthChangePercent: 0,
      avgRir: null,
      headline: `${profileName}, zaczynasz od zera!`,
      insights: [
        'Zrób dzisiaj pierwszy trening i wpisz ciężar, powtórzenia oraz zapas (RIR).',
        'Po zapisaniu AI oceni Twoją siłę i podniesie cele zaznaczone na czerwono.',
      ],
      topExercises: [],
    };
  }

  const chronological = [...workouts].sort(
    (a, b) => Date.parse(a.finishedAt) - Date.parse(b.finishedAt),
  );

  const now = Date.now();
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  const workoutsLast7Days = chronological.filter(
    (w) => now - Date.parse(w.finishedAt) <= sevenDaysMs,
  ).length;

  const recentWorkouts = chronological.slice(-3);
  const avgRir = computeAvgRir(recentWorkouts);

  const byExercise = new Map<
    string,
    {
      name: string;
      muscleGroup: MuscleGroup;
      sessions: Array<{ e1rm: number; weight: number; reps: number }>;
    }
  >();

  for (const workout of chronological) {
    for (const exercise of workout.exercises) {
      const working = exercise.sets.filter(
        (s) => s.completed && s.setType !== 'warmup' && s.reps > 0,
      );
      if (working.length === 0) continue;

      let bestE1rm = 0;
      let bestWeight = 0;
      let bestReps = 0;
      for (const s of working) {
        const w = Math.max(0, s.weightKg);
        const r = Math.max(0, s.reps);
        const metric = w > 0 ? estimate1RM(w, r) : r;
        if (metric >= bestE1rm) {
          bestE1rm = metric;
          bestWeight = w;
          bestReps = r;
        }
      }

      const entry = byExercise.get(exercise.exerciseId) ?? {
        name: exercise.name,
        muscleGroup: exercise.muscleGroup,
        sessions: [],
      };
      entry.sessions.push({ e1rm: bestE1rm, weight: bestWeight, reps: bestReps });
      byExercise.set(exercise.exerciseId, entry);
    }
  }

  const summaries: ExerciseProgressSummary[] = [];
  let weightedPctSum = 0;
  let weightedPctCount = 0;

  for (const [exerciseId, data] of byExercise.entries()) {
    const first = data.sessions[0];
    const latest = data.sessions[data.sessions.length - 1];
    const deltaKg = Math.round((latest.e1rm - first.e1rm) * 10) / 10;
    const deltaPercent =
      first.e1rm > 0
        ? Math.round(((latest.e1rm - first.e1rm) / first.e1rm) * 1000) / 10
        : 0;

    let statusLabel = 'Baza';
    if (data.sessions.length >= 2) {
      if (deltaPercent > 0.5) {
        statusLabel = formatPct(deltaPercent);
      } else if (deltaPercent < -1) {
        statusLabel = formatPct(deltaPercent);
      } else {
        statusLabel = 'Stabilnie';
      }
      weightedPctSum += deltaPercent;
      weightedPctCount += 1;
    }

    summaries.push({
      exerciseId,
      name: data.name,
      muscleGroup: data.muscleGroup,
      sessionsCount: data.sessions.length,
      firstE1rm: Math.round(first.e1rm * 10) / 10,
      latestE1rm: Math.round(latest.e1rm * 10) / 10,
      latestBestWeightKg: latest.weight,
      latestBestReps: latest.reps,
      deltaPercent,
      deltaKg,
      statusLabel,
    });
  }

  summaries.sort((a, b) => {
    if (b.sessionsCount >= 2 && a.sessionsCount < 2) return 1;
    if (a.sessionsCount >= 2 && b.sessionsCount < 2) return -1;
    return b.deltaPercent - a.deltaPercent || b.latestBestWeightKg - a.latestBestWeightKg;
  });

  const strengthChangePercent =
    weightedPctCount > 0
      ? Math.round((weightedPctSum / weightedPctCount) * 10) / 10
      : 0;

  const latestWorkout = chronological[chronological.length - 1];
  const recentPrCount = latestWorkout.personalRecords.length;

  let trend: ProgressTrend = 'steady';
  let trendLabel = 'Stabilny progres';
  let headline = 'Dobra regularność — trzymaj tempo i zapas.';

  if (avgRir !== null && avgRir <= 0.8 && workouts.length >= 2) {
    trend = 'fatigue';
    trendLabel = 'Uwaga: zmęczenie';
    headline = 'Ostatnie serie były bardzo blisko upadku.';
  } else if (strengthChangePercent >= 1.5 || recentPrCount > 0) {
    trend = 'rising';
    trendLabel = 'Siła rośnie';
    headline =
      strengthChangePercent >= 1.5
        ? `Świetna robota — siła w górę o ${formatPct(strengthChangePercent)}!`
        : `Nowy rekord osobisty (${recentPrCount} PR) w ostatnim treningu!`;
  } else if (workouts.length === 1) {
    trend = 'rising';
    trendLabel = 'Dobry początek';
    headline = 'Pierwszy trening zapisany — AI ma już punkt wyjścia!';
  }

  const insights: string[] = [];

  if (trend === 'fatigue') {
    insights.push(
      `Średni zapas spadł do RIR ${formatNumberPl(avgRir ?? 0)} — AI może zaproponować lżejszy dzień lub utrzymanie ciężaru.`,
    );
  } else if (avgRir !== null) {
    insights.push(
      `Średni zapas z ostatnich treningów to RIR ${formatNumberPl(avgRir)} — bezpieczna strefa do dokładania ciężaru.`,
    );
  }

  const bestUp = summaries.find((s) => s.sessionsCount >= 2 && s.deltaPercent > 0);
  if (bestUp) {
    const metricText =
      bestUp.latestBestWeightKg > 0
        ? formatKg(bestUp.latestBestWeightKg)
        : `${bestUp.latestBestReps} powt.`;
    insights.push(
      `Najmocniejszy progres: ${bestUp.name} (${metricText}, ${formatPct(bestUp.deltaPercent)}).`,
    );
  }

  if (nextPlan) {
    const jumps = nextPlan.exercises.filter(
      (e) => e.action === 'increase_weight' || e.action === 'increase_reps',
    ).length;
    if (jumps > 0) {
      insights.push(
        `Na kolejny dzień (${nextPlan.routineName.split('–')[0].trim()}) AI podniosło cele w ${jumps} ćw. — patrz na czerwone pola.`,
      );
    }
  }

  if (insights.length === 0) {
    insights.push('Po kolejnej sesji AI porówna wyniki i pokaże procentowy wzrost siły.');
  }

  return {
    trend,
    trendLabel,
    totalWorkouts: workouts.length,
    planTargetWorkouts,
    workoutsLast7Days,
    strengthChangePercent,
    avgRir,
    headline,
    insights: insights.slice(0, 3),
    topExercises: summaries.slice(0, 8),
  };
}

export function createProgressSnapshot(
  workout: Workout,
  allWorkoutsAfterSave: Workout[],
  routines: Routine[],
  nextPlan: NextPlan | null,
  profileName: string,
): ProgressSnapshot {
  const report = analyzeProfileProgress(
    allWorkoutsAfterSave,
    routines,
    nextPlan,
    profileName,
  );
  return {
    id: `snap_${workout.id}`,
    createdAt: workout.finishedAt,
    workoutId: workout.id,
    routineName: workout.routineName,
    totalWorkouts: report.totalWorkouts,
    strengthChangePercent: report.strengthChangePercent,
    trend: report.trend,
    headline: report.headline,
    insights: report.insights,
    avgRir: report.avgRir,
  };
}
