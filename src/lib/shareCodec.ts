import type {
  LoggedExercise,
  LoggedSet,
  MuscleGroup,
  RoutineExercise,
  SharedRoutinePayload,
  Workout,
} from '../types/workout';

const VALID_MUSCLE_GROUPS: ReadonlySet<string> = new Set<MuscleGroup>([
  'Klatka',
  'Plecy',
  'Nogi',
  'Pośladki',
  'Barki',
  'Biceps',
  'Triceps',
  'Brzuch',
  'Inne',
]);

const MAX_RAW_INPUT_LENGTH = 100_000;
const MAX_DECODED_BYTES = 200_000;
const MAX_ROUTINES = 20;
const MAX_EXERCISES_PER_ROUTINE = 40;
const MAX_TITLE_LENGTH = 120;
const MAX_AUTHOR_LENGTH = 60;
const MAX_DESCRIPTION_LENGTH = 400;
const MAX_ROUTINE_NAME_LENGTH = 100;
const MAX_SPLIT_GROUP_LENGTH = 60;
const MAX_NOTES_LENGTH = 500;
const MAX_EXERCISE_ID_LENGTH = 80;
const MAX_EXERCISE_NAME_LENGTH = 100;
const MAX_TEMPO_LENGTH = 16;

interface MinifiedRoutineExercise {
  i: string;
  n: string;
  m: MuscleGroup;
  s: number;
  mn: number;
  mx: number;
  r: number;
  t: string;
  st: number;
  rs: number;
}

interface MinifiedRoutine {
  n: string;
  g: string;
  o: number;
  nt?: string;
  e: MinifiedRoutineExercise[];
}

interface MinifiedSharePayload {
  v: 1;
  a?: string;
  t: string;
  d?: string;
  r: MinifiedRoutine[];
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toBase64Url(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(encoded: string): Uint8Array {
  if (!/^[A-Za-z0-9\-_]+$/.test(encoded)) {
    throw new Error('Kod planu zawiera niedozwolone znaki.');
  }
  const paddedLength = Math.ceil(encoded.length / 4) * 4;
  const base64 = encoded
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(paddedLength, '=');

  let binary: string;
  try {
    binary = atob(base64);
  } catch {
    throw new Error('Nie udało się odczytać zakodowanego planu.');
  }

  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function compressDeflateRaw(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') {
    return null;
  }

  try {
    const cs = new CompressionStream('deflate-raw');
    const writer = cs.writable.getWriter();
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const writePromise = writer.write(copy).then(() => writer.close());
    const reader = cs.readable.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        total += value.byteLength;
      }
    }

    await writePromise;
    const output = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      output.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return output;
  } catch {
    return null;
  }
}

async function decompressDeflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error(
      'Twoja przeglądarka nie obsługuje rozpakowywania skompresowanych linków planów.',
    );
  }

  let ds: DecompressionStream;
  try {
    ds = new DecompressionStream('deflate-raw');
  } catch {
    throw new Error(
      'Twoja przeglądarka nie obsługuje rozpakowywania skompresowanych linków planów.',
    );
  }

  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);

  const writePromise = writer.write(copy).then(() => writer.close()).catch(() => {
    // Error is surfaced by reading the readable side.
  });

  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > MAX_DECODED_BYTES) {
          await reader.cancel();
          throw new Error('Rozpakowany plan przekracza bezpieczny limit rozmiaru.');
        }
        chunks.push(value);
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('limit rozmiaru')) {
      throw err;
    }
    throw new Error('Nie udało się rozpakować kodu planu. Link może być ucięty lub uszkodzony.');
  } finally {
    await writePromise;
  }

  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}

function clampString(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

function minifyPayload(payload: SharedRoutinePayload): MinifiedSharePayload {
  const title = clampString(payload.title, MAX_TITLE_LENGTH);
  if (!title) {
    throw new Error('Udostępniany plan musi mieć nazwę.');
  }
  if (!Array.isArray(payload.routines) || payload.routines.length === 0) {
    throw new Error('Udostępniany plan musi zawierać co najmniej jeden dzień treningowy.');
  }
  if (payload.routines.length > MAX_ROUTINES) {
    throw new Error(`Można udostępnić maksymalnie ${MAX_ROUTINES} dni treningowych naraz.`);
  }

  const minified: MinifiedSharePayload = {
    v: 1,
    t: title,
    r: payload.routines.map((routine, idx) => {
      const name = clampString(routine.name, MAX_ROUTINE_NAME_LENGTH);
      if (!name) {
        throw new Error('Każdy dzień treningowy w udostępnianym planie musi mieć nazwę.');
      }
      if (!Array.isArray(routine.exercises)) {
        throw new Error(`Dzień „${name}” ma nieprawidłową listę ćwiczeń.`);
      }
      if (routine.exercises.length > MAX_EXERCISES_PER_ROUTINE) {
        throw new Error(
          `Dzień „${name}” przekracza limit ${MAX_EXERCISES_PER_ROUTINE} ćwiczeń.`,
        );
      }

      const item: MinifiedRoutine = {
        n: name,
        g: clampString(routine.splitGroup || 'Własny plan', MAX_SPLIT_GROUP_LENGTH),
        o: Math.round(clampNumber(routine.orderIndex, 0, 99, idx)),
        e: routine.exercises.map((ex) => ({
          i: clampString(ex.exerciseId, MAX_EXERCISE_ID_LENGTH),
          n: clampString(ex.name, MAX_EXERCISE_NAME_LENGTH),
          m: VALID_MUSCLE_GROUPS.has(ex.muscleGroup) ? ex.muscleGroup : 'Inne',
          s: Math.round(clampNumber(ex.targetSets, 1, 30, 3)),
          mn: Math.round(clampNumber(ex.repRangeMin, 1, 100, 8)),
          mx: Math.round(clampNumber(ex.repRangeMax, 1, 200, 12)),
          r: Math.round(clampNumber(ex.targetRir, 0, 10, 2) * 10) / 10,
          t: clampString(ex.tempo || '2-0-1-0', MAX_TEMPO_LENGTH),
          st: Math.round(clampNumber(ex.weightStepKg, 0, 50, 2.5) * 100) / 100,
          rs: Math.round(clampNumber(ex.restSeconds, 0, 900, 120)),
        })),
      };

      const notes = clampString(routine.notes || '', MAX_NOTES_LENGTH);
      if (notes) {
        item.nt = notes;
      }
      return item;
    }),
  };

  const author = clampString(payload.author || '', MAX_AUTHOR_LENGTH);
  if (author) minified.a = author;

  const description = clampString(payload.description || '', MAX_DESCRIPTION_LENGTH);
  if (description) minified.d = description;

  return minified;
}

function validateAndExpandPayload(parsed: unknown): SharedRoutinePayload {
  if (!isPlainObject(parsed)) {
    throw new Error('Zawartość linku nie jest poprawnym planem treningowym.');
  }

  if (parsed.v !== 1) {
    throw new Error('Nieobsługiwana wersja udostępnionego planu.');
  }

  if (typeof parsed.t !== 'string' || parsed.t.trim().length === 0) {
    throw new Error('Udostępniony plan nie zawiera poprawnego tytułu.');
  }
  const title = clampString(parsed.t, MAX_TITLE_LENGTH);
  const author =
    typeof parsed.a === 'string' ? clampString(parsed.a, MAX_AUTHOR_LENGTH) : '';
  const description =
    typeof parsed.d === 'string' ? clampString(parsed.d, MAX_DESCRIPTION_LENGTH) : '';

  if (!Array.isArray(parsed.r) || parsed.r.length === 0) {
    throw new Error('Udostępniony plan nie zawiera żadnych dni treningowych.');
  }
  if (parsed.r.length > MAX_ROUTINES) {
    throw new Error(`Plan zawiera zbyt wiele dni treningowych (maks. ${MAX_ROUTINES}).`);
  }

  const routines: SharedRoutinePayload['routines'] = parsed.r.map((entry, routineIdx) => {
    if (!isPlainObject(entry)) {
      throw new Error('Jeden z dni treningowych w planie ma nieprawidłowy format.');
    }
    if (typeof entry.n !== 'string' || entry.n.trim().length === 0) {
      throw new Error('Jeden z dni treningowych nie ma nazwy.');
    }
    if (!Array.isArray(entry.e)) {
      throw new Error(`Lista ćwiczeń w dniu „${entry.n.trim()}” jest nieprawidłowa.`);
    }
    if (entry.e.length > MAX_EXERCISES_PER_ROUTINE) {
      throw new Error(
        `Dzień „${entry.n.trim()}” zawiera zbyt wiele ćwiczeń (maks. ${MAX_EXERCISES_PER_ROUTINE}).`,
      );
    }

    const exercises: RoutineExercise[] = entry.e.map((rawEx) => {
      if (!isPlainObject(rawEx)) {
        throw new Error('Jedno z ćwiczeń w planie ma nieprawidłowy format.');
      }
      if (typeof rawEx.i !== 'string' || rawEx.i.trim().length === 0) {
        throw new Error('Jedno z ćwiczeń nie posiada identyfikatora.');
      }
      if (typeof rawEx.n !== 'string' || rawEx.n.trim().length === 0) {
        throw new Error('Jedno z ćwiczeń nie posiada nazwy.');
      }
      if (typeof rawEx.m !== 'string' || !VALID_MUSCLE_GROUPS.has(rawEx.m)) {
        throw new Error(`Ćwiczenie „${rawEx.n.trim()}” ma nieprawidłową partię mięśniową.`);
      }

      const repRangeMin = Math.round(clampNumber(rawEx.mn, 1, 100, 8));
      const repRangeMax = Math.max(
        repRangeMin,
        Math.round(clampNumber(rawEx.mx, 1, 200, Math.max(repRangeMin, 12))),
      );

      return {
        exerciseId: clampString(rawEx.i, MAX_EXERCISE_ID_LENGTH),
        name: clampString(rawEx.n, MAX_EXERCISE_NAME_LENGTH),
        muscleGroup: rawEx.m as MuscleGroup,
        targetSets: Math.round(clampNumber(rawEx.s, 1, 30, 3)),
        repRangeMin,
        repRangeMax,
        targetRir: Math.round(clampNumber(rawEx.r, 0, 10, 2) * 10) / 10,
        tempo:
          typeof rawEx.t === 'string' && rawEx.t.trim().length > 0
            ? clampString(rawEx.t, MAX_TEMPO_LENGTH)
            : '2-0-1-0',
        weightStepKg: Math.round(clampNumber(rawEx.st, 0, 50, 2.5) * 100) / 100,
        restSeconds: Math.round(clampNumber(rawEx.rs, 0, 900, 120)),
      };
    });

    return {
      name: clampString(entry.n, MAX_ROUTINE_NAME_LENGTH),
      splitGroup:
        typeof entry.g === 'string' && entry.g.trim().length > 0
          ? clampString(entry.g, MAX_SPLIT_GROUP_LENGTH)
          : 'Udostępniony plan',
      orderIndex: Math.round(clampNumber(entry.o, 0, 99, routineIdx)),
      notes: typeof entry.nt === 'string' ? clampString(entry.nt, MAX_NOTES_LENGTH) : '',
      exercises,
    };
  });

  return {
    v: 1,
    author,
    title,
    description,
    routines,
  };
}

export async function encodeSharedRoutine(
  payload: SharedRoutinePayload,
): Promise<string> {
  const minified = minifyPayload(payload);
  const json = JSON.stringify(minified);
  const utf8Bytes = new TextEncoder().encode(json);

  const compressed = await compressDeflateRaw(utf8Bytes);
  if (compressed && compressed.byteLength < utf8Bytes.byteLength) {
    return `z1.${toBase64Url(compressed)}`;
  }

  return `u1.${toBase64Url(utf8Bytes)}`;
}

export function extractShareParamFromUrl(search?: string): string | null {
  const source =
    search !== undefined
      ? search
      : typeof window !== 'undefined'
        ? window.location.search
        : '';

  if (!source) return null;
  const trimmed = source.trim();
  if (!trimmed) return null;

  let queryString = trimmed;
  if (trimmed.includes('://')) {
    try {
      const parsed = new URL(trimmed);
      const fromSearch = parsed.searchParams.get('share');
      if (fromSearch && fromSearch.trim()) {
        return fromSearch.trim();
      }
      const hashQueryIdx = parsed.hash.indexOf('?');
      if (hashQueryIdx >= 0) {
        queryString = parsed.hash.slice(hashQueryIdx + 1);
      } else {
        return null;
      }
    } catch {
      return null;
    }
  } else {
    const qIndex = trimmed.indexOf('?');
    if (qIndex >= 0) {
      queryString = trimmed.slice(qIndex + 1);
    }
    const hashIdx = queryString.indexOf('#');
    if (hashIdx >= 0) {
      queryString = queryString.slice(0, hashIdx);
    }
  }

  const params = new URLSearchParams(queryString);
  const shareValue = params.get('share');
  if (!shareValue || !shareValue.trim()) {
    return null;
  }
  return shareValue.trim();
}

export async function decodeSharedRoutine(
  rawInput: string,
): Promise<SharedRoutinePayload> {
  if (typeof rawInput !== 'string' || rawInput.trim().length === 0) {
    throw new Error('Wklej link lub kod udostępnionego planu treningowego.');
  }

  const trimmed = rawInput.trim();
  if (trimmed.length > MAX_RAW_INPUT_LENGTH) {
    throw new Error('Kod planu jest zbyt długi i przekracza dopuszczalny limit.');
  }

  let code = trimmed;
  if (
    trimmed.includes('share=') ||
    trimmed.includes('://') ||
    trimmed.startsWith('?')
  ) {
    const extracted = extractShareParamFromUrl(trimmed);
    if (!extracted) {
      throw new Error('W podanym linku nie znaleziono parametru planu treningowego.');
    }
    code = extracted;
  }

  let decodedBytes: Uint8Array;
  if (code.startsWith('z1.')) {
    const payloadPart = code.slice(3);
    if (!payloadPart) {
      throw new Error('Kod planu jest pusty lub ucięty.');
    }
    const compressedBytes = fromBase64Url(payloadPart);
    decodedBytes = await decompressDeflateRaw(compressedBytes);
  } else if (code.startsWith('u1.')) {
    const payloadPart = code.slice(3);
    if (!payloadPart) {
      throw new Error('Kod planu jest pusty lub ucięty.');
    }
    decodedBytes = fromBase64Url(payloadPart);
    if (decodedBytes.byteLength > MAX_DECODED_BYTES) {
      throw new Error('Rozmiar danych planu przekracza bezpieczny limit.');
    }
  } else {
    throw new Error(
      'Nieprawidłowy format kodu planu. Sprawdź, czy skopiowano cały link lub kod.',
    );
  }

  let jsonText: string;
  try {
    jsonText = new TextDecoder('utf-8', { fatal: true }).decode(decodedBytes);
  } catch {
    throw new Error('Nie udało się odczytać tekstu planu (uszkodzone kodowanie).');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Dane planu są uszkodzone (nieprawidłowy JSON).');
  }

  return validateAndExpandPayload(parsed);
}

export async function buildShareUrl(
  payload: SharedRoutinePayload,
): Promise<string> {
  const code = await encodeSharedRoutine(payload);
  if (typeof window === 'undefined' || !window.location) {
    return `?share=${encodeURIComponent(code)}`;
  }

  const origin = window.location.origin;
  const pathname = window.location.pathname || '/';
  return `${origin}${pathname}?share=${encodeURIComponent(code)}`;
}

function formatKgPolish(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  const isNeg = rounded < 0;
  const abs = Math.abs(rounded);
  const fixed = Number.isInteger(abs) ? String(abs) : abs.toFixed(1);
  const [intPart, decPart] = fixed.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const sign = isNeg ? '-' : '';
  return decPart ? `${sign}${grouped},${decPart} kg` : `${sign}${grouped} kg`;
}

function formatDurationPolish(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;

  if (hours > 0) {
    return minutes > 0 ? `${hours} godz. ${minutes} min` : `${hours} godz.`;
  }
  if (minutes > 0) {
    return `${minutes} min`;
  }
  return `${secs} s`;
}

function formatPolishSetsCount(count: number): string {
  if (count === 1) return '1 seria';
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${count} serie`;
  }
  return `${count} serii`;
}

function scoreSetForTop(set: LoggedSet): number {
  if (set.reps <= 0) return 0;
  if (set.weightKg <= 0) return set.reps;
  return set.weightKg * (1 + set.reps / 30);
}

function findTopSet(exercise: LoggedExercise): LoggedSet | null {
  const completed = exercise.sets.filter((s) => s.completed);
  const working = completed.filter((s) => s.setType !== 'warmup');
  const pool = working.length > 0 ? working : completed.length > 0 ? completed : exercise.sets;
  if (pool.length === 0) return null;

  let best = pool[0];
  let bestScore = scoreSetForTop(best);
  for (let i = 1; i < pool.length; i += 1) {
    const candidate = pool[i];
    const score = scoreSetForTop(candidate);
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

export function formatWorkoutShareText(workout: Workout): string {
  const lines: string[] = [];
  lines.push(`💪 ${workout.routineName}`);

  const stats: string[] = [
    formatDurationPolish(workout.durationSeconds),
    formatKgPolish(workout.totalVolumeKg),
    formatPolishSetsCount(workout.totalSets),
  ];
  lines.push(stats.join(' · '));

  if (workout.exercises.length > 0) {
    lines.push('');
    for (const exercise of workout.exercises) {
      const completedWorking = exercise.sets.filter(
        (s) => s.completed && s.setType !== 'warmup',
      );
      const count =
        completedWorking.length > 0
          ? completedWorking.length
          : exercise.sets.filter((s) => s.completed).length || exercise.sets.length;
      const topSet = findTopSet(exercise);

      if (topSet) {
        const loadText =
          topSet.weightKg > 0 ? formatKgPolish(topSet.weightKg) : 'Masa ciała';
        const rirPart = topSet.rir >= 0 ? ` @ RIR ${topSet.rir}` : '';
        lines.push(
          `• ${exercise.name}: ${formatPolishSetsCount(count)} (top: ${loadText} × ${topSet.reps}${rirPart})`,
        );
      } else {
        lines.push(`• ${exercise.name}: ${formatPolishSetsCount(count)}`);
      }
    }
  }

  if (workout.personalRecords.length > 0) {
    lines.push('');
    lines.push('🏆 Nowe rekordy:');
    for (const pr of workout.personalRecords) {
      const typeLabel =
        pr.type === 'weight'
          ? 'ciężar'
          : pr.type === 'e1rm'
            ? 'szac. 1RM'
            : 'objętość';
      lines.push(
        `• ${pr.exerciseName} — ${typeLabel}: ${formatKgPolish(pr.value)}`,
      );
    }
  }

  if (workout.notes.trim().length > 0) {
    lines.push('');
    lines.push(`Notatka: ${workout.notes.trim()}`);
  }

  return lines.join('\n');
}
