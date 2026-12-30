import {
  IMPORTED_SEED_VERSION,
  OLD_SEEDED_WORKOUT_IDS,
  PAWEL_TODAY_WORKOUT_ID,
  buildOliwiaProfileData,
  buildPawelProfileData,
  buildPawelTodayWorkout,
} from '../data/importedPlans';
import { createProgressSnapshot } from './aiCoach';
import { generateNextTrainingDay } from './progressionEngine';
import type {
  ActiveWorkoutState,
  ExerciseDefinition,
  NextPlan,
  ProfileData,
  ProgressionStyle,
  Routine,
  UserProfile,
  Workout,
} from '../types/workout';

export interface PersistedAppState {
  version: 1;
  seedVersion?: number;
  activeProfileId: string;
  profiles: Record<string, ProfileData>;
  activeWorkout: ActiveWorkoutState | null;
  theme: 'light' | 'dark';
}

interface BackupEnvelope {
  app: 'progres-trening';
  formatVersion: 1;
  exportedAt: string;
  data: PersistedAppState;
}

const IDB_NAME = 'progres_trening_db';
const IDB_STORE = 'app_state';
const IDB_KEY = 'root';
const IDB_VERSION = 1;
const LS_KEY = 'progres_trening_state_v1';

const VALID_PROGRESSION_STYLES: ReadonlySet<string> = new Set<ProgressionStyle>([
  'balanced',
  'strength',
  'hypertrophy',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isValidTheme(value: unknown): value is 'light' | 'dark' {
  return value === 'light' || value === 'dark';
}

function isValidProfile(value: unknown): value is UserProfile {
  if (!isPlainObject(value)) return false;
  return (
    isString(value.id) &&
    value.id.trim().length > 0 &&
    isString(value.name) &&
    value.name.trim().length > 0 &&
    (value.defaultUnit === 'kg' || value.defaultUnit === 'lb') &&
    isString(value.progressionStyle) &&
    VALID_PROGRESSION_STYLES.has(value.progressionStyle) &&
    isString(value.lastCompletedRoutineId) &&
    isString(value.createdAt)
  );
}

function isValidNextPlan(value: unknown): value is NextPlan | null {
  if (value === null) return true;
  if (!isPlainObject(value)) return false;
  return (
    isString(value.basedOnWorkoutId) &&
    isString(value.routineId) &&
    isString(value.routineName) &&
    isString(value.splitGroup) &&
    isString(value.summaryNote) &&
    Array.isArray(value.exercises) &&
    isString(value.generatedAt)
  );
}

function isValidProfileData(value: unknown): value is ProfileData {
  if (!isPlainObject(value)) return false;
  if (!isValidProfile(value.profile)) return false;
  if (!Array.isArray(value.routines)) return false;
  if (!Array.isArray(value.workouts)) return false;
  if (!Array.isArray(value.customExercises)) return false;
  if (!isValidNextPlan(value.nextPlan ?? null)) return false;

  const routinesValid = value.routines.every(
    (r): r is Routine =>
      isPlainObject(r) &&
      isString(r.id) &&
      isString(r.name) &&
      Array.isArray(r.exercises),
  );
  if (!routinesValid) return false;

  const workoutsValid = value.workouts.every(
    (w): w is Workout =>
      isPlainObject(w) &&
      isString(w.id) &&
      isString(w.routineName) &&
      Array.isArray(w.exercises),
  );
  if (!workoutsValid) return false;

  const customExercisesValid = value.customExercises.every(
    (e): e is ExerciseDefinition =>
      isPlainObject(e) && isString(e.id) && isString(e.name),
  );
  return customExercisesValid;
}

function isValidActiveWorkout(value: unknown): value is ActiveWorkoutState | null {
  if (value === null) return true;
  if (!isPlainObject(value)) return false;
  return (
    isString(value.routineId) &&
    isString(value.routineName) &&
    isString(value.startedAt) &&
    isString(value.notes) &&
    Array.isArray(value.exercises)
  );
}

function validatePersistedState(
  raw: unknown,
  strict: boolean,
): { ok: true; state: PersistedAppState } | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return {
      ok: false,
      error: 'Kopia zapasowa ma nieprawidłowy format główny (oczekiwano obiektu).',
    };
  }

  if (raw.version !== 1) {
    return {
      ok: false,
      error: 'Nieobsługiwana wersja pliku kopii zapasowej.',
    };
  }

  if (!isPlainObject(raw.profiles)) {
    return {
      ok: false,
      error: 'Brak poprawnych danych profili w kopii zapasowej.',
    };
  }

  const profileKeys = Object.keys(raw.profiles);
  if (profileKeys.length === 0) {
    return {
      ok: false,
      error: 'Kopia zapasowa nie zawiera żadnego profilu użytkownika.',
    };
  }

  const normalizedProfiles: Record<string, ProfileData> = {};
  for (const key of profileKeys) {
    const entry = raw.profiles[key];
    if (!isValidProfileData(entry)) {
      return {
        ok: false,
        error: `Dane profilu „${key}” są uszkodzone lub niekompletne.`,
      };
    }
    normalizedProfiles[key] = {
      profile: {
        ...entry.profile,
      },
      routines: entry.routines,
      workouts: entry.workouts,
      nextPlan: entry.nextPlan ?? null,
      customExercises: entry.customExercises,
      progressSnapshots: Array.isArray(entry.progressSnapshots)
        ? entry.progressSnapshots
        : [],
    };
  }

  let activeProfileId = isString(raw.activeProfileId) ? raw.activeProfileId : '';
  if (!activeProfileId || !(activeProfileId in normalizedProfiles)) {
    if (strict) {
      return {
        ok: false,
        error: 'Aktywny profil wskazany w kopii zapasowej nie istnieje.',
      };
    }
    activeProfileId = profileKeys[0];
  }

  const activeWorkoutRaw = raw.activeWorkout === undefined ? null : raw.activeWorkout;
  if (!isValidActiveWorkout(activeWorkoutRaw)) {
    if (strict) {
      return {
        ok: false,
        error: 'Zapisany aktywny trening w kopii zapasowej ma nieprawidłowy format.',
      };
    }
  }
  const activeWorkout = isValidActiveWorkout(activeWorkoutRaw) ? activeWorkoutRaw : null;

  const theme = isValidTheme(raw.theme) ? raw.theme : 'light';
  if (strict && raw.theme !== undefined && !isValidTheme(raw.theme)) {
    return {
      ok: false,
      error: 'Nieprawidłowe ustawienie motywu w kopii zapasowej.',
    };
  }

  const seedVersion =
    typeof raw.seedVersion === 'number' && Number.isFinite(raw.seedVersion)
      ? raw.seedVersion
      : undefined;

  return {
    ok: true,
    state: {
      version: 1,
      ...(seedVersion !== undefined ? { seedVersion } : {}),
      activeProfileId,
      profiles: normalizedProfiles,
      activeWorkout,
      theme,
    },
  };
}

export function createDefaultAppState(): PersistedAppState {
  const pawel = buildPawelProfileData();
  const oliwia = buildOliwiaProfileData();
  return {
    version: 1,
    seedVersion: IMPORTED_SEED_VERSION,
    activeProfileId: pawel.profile.id,
    profiles: {
      [pawel.profile.id]: pawel,
      [oliwia.profile.id]: oliwia,
    },
    activeWorkout: null,
    theme: 'light',
  };
}

function openDatabase(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }

    try {
      const request = indexedDB.open(IDB_NAME, IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readFromIndexedDB(): Promise<unknown> {
  const db = await openDatabase();
  if (!db) return undefined;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);

      req.onsuccess = () => {
        resolve(req.result);
      };
      req.onerror = () => {
        resolve(undefined);
      };
      tx.oncomplete = () => {
        db.close();
      };
      tx.onabort = () => {
        db.close();
        resolve(undefined);
      };
      tx.onerror = () => {
        db.close();
        resolve(undefined);
      };
    } catch {
      db.close();
      resolve(undefined);
    }
  });
}

async function writeToIndexedDB(state: PersistedAppState): Promise<void> {
  const db = await openDatabase();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(state, IDB_KEY);

      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

function readFromLocalStorage(): unknown {
  if (typeof localStorage === 'undefined') return undefined;
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return undefined;
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

function writeToLocalStorage(state: PersistedAppState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(state));
  } catch {
    // Gracefully ignore QuotaExceededError or disabled storage in private mode.
  }
}

function applyImportedPlansMigration(state: PersistedAppState): PersistedAppState {
  if ((state.seedVersion ?? 0) >= IMPORTED_SEED_VERSION) {
    return state;
  }

  const allProfiles = Object.values(state.profiles);
  const hasUserWorkouts = allProfiles.some((entry) =>
    entry.workouts.some((w) => !OLD_SEEDED_WORKOUT_IDS.has(w.id)),
  );
  const hasUserCustomExercises = allProfiles.some(
    (entry) => entry.customExercises.length > 0,
  );

  if (!hasUserWorkouts && !hasUserCustomExercises && state.activeWorkout === null) {
    return {
      ...createDefaultAppState(),
      theme: state.theme,
    };
  }

  const nextProfiles: Record<string, ProfileData> = { ...state.profiles };
  if (nextProfiles.oliwka && !nextProfiles.oliwia) {
    nextProfiles.oliwia = {
      ...nextProfiles.oliwka,
      profile: {
        ...nextProfiles.oliwka.profile,
        id: 'oliwia',
        name: 'Oliwia',
      },
    };
    delete nextProfiles.oliwka;
  }
  if (!nextProfiles.pawel) {
    nextProfiles.pawel = buildPawelProfileData();
  } else if (
    !nextProfiles.pawel.workouts.some((w) => w.id === PAWEL_TODAY_WORKOUT_ID)
  ) {
    const pawel = nextProfiles.pawel;
    const todayWorkout = buildPawelTodayWorkout(pawel.routines);
    const updatedWorkouts = [todayWorkout, ...pawel.workouts];
    const nextPlan = generateNextTrainingDay(
      pawel.routines,
      updatedWorkouts,
      'pawel-t2',
      pawel.profile.progressionStyle,
      todayWorkout.id,
    );
    const snapshot = createProgressSnapshot(
      todayWorkout,
      updatedWorkouts,
      pawel.routines,
      nextPlan,
      pawel.profile.name,
    );
    nextProfiles.pawel = {
      ...pawel,
      profile: {
        ...pawel.profile,
        lastCompletedRoutineId: 'pawel-t2',
      },
      workouts: updatedWorkouts,
      nextPlan,
      progressSnapshots: [snapshot, ...(pawel.progressSnapshots ?? [])].slice(0, 50),
    };
  }
  if (!nextProfiles.oliwia) {
    nextProfiles.oliwia = buildOliwiaProfileData();
  }

  const nextActiveId =
    state.activeProfileId === 'oliwka' ? 'oliwia' : state.activeProfileId;

  return {
    ...state,
    seedVersion: IMPORTED_SEED_VERSION,
    activeProfileId: nextActiveId in nextProfiles ? nextActiveId : 'pawel',
    profiles: nextProfiles,
  };
}

export async function loadAppState(): Promise<PersistedAppState> {
  try {
    const idbRaw = await readFromIndexedDB();
    if (idbRaw !== undefined) {
      const checked = validatePersistedState(idbRaw, false);
      if (checked.ok) {
        return applyImportedPlansMigration(checked.state);
      }
    }
  } catch {
    // Fall through to localStorage mirror.
  }

  const lsRaw = readFromLocalStorage();
  if (lsRaw !== undefined) {
    const checked = validatePersistedState(lsRaw, false);
    if (checked.ok) {
      return applyImportedPlansMigration(checked.state);
    }
  }

  return createDefaultAppState();
}

export async function saveAppState(state: PersistedAppState): Promise<void> {
  // Mirror synchronously first so sudden Safari tab suspension keeps the latest write.
  writeToLocalStorage(state);

  try {
    await writeToIndexedDB(state);
  } catch {
    // Swallow storage quota/environment errors to avoid unhandled rejections.
  }
}

export function exportAppBackup(state: PersistedAppState): string {
  const envelope: BackupEnvelope = {
    app: 'progres-trening',
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    data: state,
  };
  return JSON.stringify(envelope, null, 2);
}

export function parseAppBackup(jsonText: string): PersistedAppState {
  if (typeof jsonText !== 'string' || jsonText.trim().length === 0) {
    throw new Error('Plik kopii zapasowej jest pusty.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error(
      'Nieprawidłowy plik JSON. Upewnij się, że wybierasz poprawną kopię zapasową.',
    );
  }

  let candidate: unknown = parsed;
  if (isPlainObject(parsed) && 'data' in parsed) {
    if (parsed.app !== undefined && parsed.app !== 'progres-trening') {
      throw new Error('Ten plik kopii zapasowej nie pochodzi z aplikacji Progres.');
    }
    if (parsed.formatVersion !== undefined && parsed.formatVersion !== 1) {
      throw new Error('Nieobsługiwana wersja formatu kopii zapasowej.');
    }
    candidate = parsed.data;
  }

  const checked = validatePersistedState(candidate, true);
  if (!checked.ok) {
    throw new Error(checked.error);
  }

  return checked.state;
}
