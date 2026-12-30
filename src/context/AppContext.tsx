import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  EXERCISE_CATALOG,
  STARTER_SPLITS,
  findExerciseById,
} from '../data/exercises';
import {
  analyzeProfileProgress,
  createProgressSnapshot,
  type AIProgressReport,
} from '../lib/aiCoach';
import {
  buildPlanForRoutine,
  computeExerciseProgression,
  detectPersonalRecords,
  estimate1RM,
  generateNextTrainingDay,
  roundToStep,
} from '../lib/progressionEngine';
import {
  createDefaultAppState,
  exportAppBackup,
  loadAppState,
  parseAppBackup,
  saveAppState,
  type PersistedAppState,
} from '../lib/storage';
import type {
  ActiveWorkoutState,
  AppTab,
  ExerciseDefinition,
  LoggedExercise,
  LoggedSet,
  NextPlan,
  ParsedVoiceSet,
  ProfileData,
  ProgressSnapshot,
  ProgressionStyle,
  Routine,
  SetType,
  SharedRoutinePayload,
  UserProfile,
  Workout,
} from '../types/workout';

export interface FinishWorkoutResult {
  workout: Workout;
  nextPlan: NextPlan | null;
  snapshot: ProgressSnapshot;
}

export interface RestTimerState {
  remainingSeconds: number;
  totalSeconds: number;
  exerciseName: string;
  isRunning: boolean;
  muted: boolean;
}

export interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'info' | 'error';
}

export interface ExerciseHistoryEntry {
  date: string;
  workoutId: string;
  routineName: string;
  exercise: LoggedExercise;
  bestE1rm: number;
  maxWeight: number;
  totalVolume: number;
}

export interface AppContextValue {
  isReady: boolean;
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;

  profiles: UserProfile[];
  activeProfile: UserProfile;
  createProfile: (name: string) => void;
  switchProfile: (profileId: string) => void;
  renameProfile: (name: string) => void;
  setProgressionStyle: (style: ProgressionStyle) => void;

  routines: Routine[];
  workouts: Workout[];
  nextPlan: NextPlan | null;
  progressSnapshots: ProgressSnapshot[];
  aiReport: AIProgressReport;
  customExercises: ExerciseDefinition[];
  allExercises: ExerciseDefinition[];
  resetActiveProfileHistory: () => void;

  activeWorkout: ActiveWorkoutState | null;
  elapsedSeconds: number;

  restTimer: RestTimerState | null;
  startRest: (seconds: number, exerciseName: string) => void;
  adjustRest: (deltaSeconds: number) => void;
  skipRest: () => void;
  toggleRestMute: () => void;

  toast: ToastState | null;
  showToast: (message: string, tone?: 'success' | 'info' | 'error') => void;

  installStarterSplit: (splitId: string) => void;
  saveRoutine: (
    input: Omit<Routine, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ) => Routine;
  deleteRoutine: (routineId: string) => void;
  importSharedRoutines: (payload: SharedRoutinePayload) => number;
  regenerateNextPlan: (preferredRoutineId?: string) => void;

  startWorkoutFromRoutine: (routineId: string, useNextTargets?: boolean) => void;
  startEmptyWorkout: () => void;
  cancelActiveWorkout: () => void;
  updateWorkoutNotes: (notes: string) => void;

  addExerciseToActiveWorkout: (exercise: ExerciseDefinition) => void;
  removeExerciseFromActiveWorkout: (loggedExerciseId: string) => void;
  updateActiveExerciseTempo: (loggedExerciseId: string, tempo: string) => void;

  addSetToActiveExercise: (loggedExerciseId: string) => void;
  removeSetFromActiveExercise: (loggedExerciseId: string, setId: string) => void;
  updateActiveSet: (
    loggedExerciseId: string,
    setId: string,
    patch: Partial<LoggedSet>,
  ) => void;
  cycleSetType: (loggedExerciseId: string, setId: string) => void;

  applyVoiceSet: (
    parsed: ParsedVoiceSet,
    targetLoggedExerciseId?: string,
  ) => { applied: boolean; message: string };
  finishWorkout: () => FinishWorkoutResult | null;
  deleteWorkout: (workoutId: string) => void;

  addCustomExercise: (
    exercise: Omit<ExerciseDefinition, 'id' | 'isCustom'>,
  ) => ExerciseDefinition;
  exportBackupJson: () => string;
  importBackupJson: (jsonText: string) => void;

  getPreviousSetsForExercise: (exerciseId: string) => LoggedSet[];
  getExerciseHistory: (exerciseId: string) => ExerciseHistoryEntry[];
  getPlanForRoutine: (routineId: string) => NextPlan | null;
}

const AppContext = createContext<AppContextValue | null>(null);

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function getActiveProfileData(state: PersistedAppState): ProfileData {
  const existing = state.profiles[state.activeProfileId];
  if (existing) return existing;
  const firstKey = Object.keys(state.profiles)[0];
  return state.profiles[firstKey];
}

function sortWorkoutsNewestFirst(workouts: Workout[]): Workout[] {
  return [...workouts].sort(
    (a, b) => Date.parse(b.finishedAt) - Date.parse(a.finishedAt),
  );
}

function findLatestLoggedSets(
  workouts: Workout[],
  exerciseId: string,
): LoggedSet[] {
  const sorted = sortWorkoutsNewestFirst(workouts);
  for (const workout of sorted) {
    const found = workout.exercises.find(
      (ex) => ex.exerciseId === exerciseId && ex.sets.some((s) => s.completed),
    );
    if (found) {
      return found.sets.filter((s) => s.completed);
    }
  }
  return [];
}

function computeNextPlanForPreferred(
  routines: Routine[],
  workouts: Workout[],
  preferredRoutineId: string | undefined,
  fallbackLastCompletedRoutineId: string,
  style: ProgressionStyle,
  basedOnWorkoutId?: string,
): NextPlan | null {
  if (routines.length === 0) return null;

  let lastCompletedForRotation = fallbackLastCompletedRoutineId;
  if (preferredRoutineId) {
    const sorted = [...routines].sort((a, b) => a.orderIndex - b.orderIndex);
    const idx = sorted.findIndex((r) => r.id === preferredRoutineId);
    if (idx >= 0) {
      if (sorted.length === 1) {
        lastCompletedForRotation = '';
      } else {
        const prevIdx = (idx - 1 + sorted.length) % sorted.length;
        lastCompletedForRotation = sorted[prevIdx].id;
      }
    }
  }

  return generateNextTrainingDay(
    routines,
    workouts,
    lastCompletedForRotation,
    style,
    basedOnWorkoutId,
  );
}

function nextSetType(current: SetType): SetType {
  if (current === 'normal') return 'warmup';
  if (current === 'warmup') return 'drop';
  return 'normal';
}

function renumberSets(sets: LoggedSet[]): LoggedSet[] {
  return sets.map((s, idx) => ({ ...s, setNumber: idx + 1 }));
}

function pluralizeDays(count: number): string {
  if (count === 1) return 'dzień';
  return 'dni';
}

function formatVoiceSummary(
  exerciseName: string,
  appliedCount: number,
  parsed: ParsedVoiceSet,
): string {
  const parts: string[] = [];
  if (appliedCount > 1) {
    parts.push(`${appliedCount} serie`);
  }
  if (parsed.weightKg !== undefined) {
    parts.push(
      parsed.weightKg === 0
        ? 'masa ciała'
        : `${String(parsed.weightKg).replace('.', ',')} kg`,
    );
  }
  if (parsed.reps !== undefined) {
    parts.push(`${parsed.reps} powt.`);
  }
  if (parsed.rir !== undefined) {
    parts.push(`RIR ${parsed.rir}`);
  }
  if (parsed.tempo) {
    parts.push(`tempo ${parsed.tempo}`);
  }
  const detail = parts.length > 0 ? `: ${parts.join(' · ')}` : '';
  return `Zapisano „${exerciseName}”${detail}`;
}

function createAudioContextSafe(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    return new AudioCtx();
  } catch {
    return null;
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [appState, setAppState] = useState<PersistedAppState>(() =>
    createDefaultAppState(),
  );
  const [isReady, setIsReady] = useState(false);
  const [activeTab, setActiveTab] = useState<AppTab>('workout');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [restTimer, setRestTimer] = useState<RestTimerState | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const stateRef = useRef<PersistedAppState>(appState);
  stateRef.current = appState;

  const hasHydratedRef = useRef(false);
  const skipNextPersistRef = useRef(true);
  const toastTimerRef = useRef<number | null>(null);
  const toastIdRef = useRef(1);
  const restEndTimeRef = useRef<number | null>(null);
  const restMutedRef = useRef(false);
  const restMetaRef = useRef<{ totalSeconds: number; exerciseName: string }>({
    totalSeconds: 0,
    exerciseName: '',
  });
  const audioCtxRef = useRef<AudioContext | null>(null);

  const showToast = useCallback(
    (message: string, tone: 'success' | 'info' | 'error' = 'info') => {
      const id = toastIdRef.current++;
      setToast({ id, message, tone });
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        setToast((prev) => (prev && prev.id === id ? null : prev));
        toastTimerRef.current = null;
      }, 3200);
    },
    [],
  );

  const playRestChime = useCallback(() => {
    if (restMutedRef.current) return;
    try {
      let ctx = audioCtxRef.current;
      if (!ctx || ctx.state === 'closed') {
        ctx = createAudioContextSafe();
        audioCtxRef.current = ctx;
      }
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {
          // Ignore autoplay restriction errors.
        });
      }

      const now = ctx.currentTime;
      const playTone = (freq: number, startOffset: number, duration: number) => {
        if (!ctx) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + startOffset);
        gain.gain.setValueAtTime(0.0001, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(0.14, now + startOffset + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + duration + 0.02);
      };

      playTone(523.25, 0, 0.24);
      playTone(659.25, 0.16, 0.34);
    } catch {
      // Ignore Web Audio errors gracefully.
    }

    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([120, 60, 120]);
      }
    } catch {
      // Ignore vibration API errors.
    }
  }, []);

  // Load persisted state on mount.
  useEffect(() => {
    let active = true;
    void loadAppState().then((loaded) => {
      if (!active) return;
      hasHydratedRef.current = true;
      skipNextPersistRef.current = true;
      stateRef.current = loaded;
      setAppState(loaded);
      setIsReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Clean up timers and audio context on unmount.
  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close().catch(() => {
          // Ignore close error.
        });
      }
    };
  }, []);

  // Keep DOM data-theme and data-profile synchronized.
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', appState.theme);
      document.documentElement.setAttribute('data-profile', appState.activeProfileId);
    }
  }, [appState.theme, appState.activeProfileId]);

  // Auto-persist every state mutation after hydration.
  useEffect(() => {
    if (!isReady || !hasHydratedRef.current) return;
    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false;
      return;
    }
    void saveAppState(appState);
  }, [appState, isReady]);

  const updateState = useCallback(
    (updater: (prev: PersistedAppState) => PersistedAppState) => {
      const next = updater(stateRef.current);
      stateRef.current = next;
      setAppState(next);
      return next;
    },
    [],
  );

  const updateActiveProfileData = useCallback(
    (updater: (prev: ProfileData) => ProfileData) => {
      return updateState((prev) => {
        const current = getActiveProfileData(prev);
        const updated = updater(current);
        return {
          ...prev,
          profiles: {
            ...prev.profiles,
            [current.profile.id]: updated,
          },
        };
      });
    },
    [updateState],
  );

  // Elapsed workout timer based on wall-clock start time.
  const activeWorkoutStartedAt = appState.activeWorkout?.startedAt ?? null;
  useEffect(() => {
    if (!activeWorkoutStartedAt) {
      setElapsedSeconds(0);
      return;
    }

    const computeElapsed = () => {
      const startMs = Date.parse(activeWorkoutStartedAt);
      if (Number.isNaN(startMs)) return 0;
      return Math.max(0, Math.floor((Date.now() - startMs) / 1000));
    };

    setElapsedSeconds(computeElapsed());
    const intervalId = window.setInterval(() => {
      setElapsedSeconds(computeElapsed());
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [activeWorkoutStartedAt]);

  // Rest timer countdown loop anchored to wall-clock end timestamp.
  const isRestRunning = restTimer?.isRunning ?? false;
  useEffect(() => {
    if (!isRestRunning) return;

    const intervalId = window.setInterval(() => {
      const endMs = restEndTimeRef.current;
      if (endMs === null) return;
      const remaining = Math.max(0, Math.ceil((endMs - Date.now()) / 1000));
      if (remaining <= 0) {
        restEndTimeRef.current = null;
        setRestTimer(null);
        playRestChime();
        showToast('Koniec przerwy — czas na kolejną serię!', 'info');
        return;
      }
      setRestTimer((prev) => {
        if (!prev || prev.remainingSeconds === remaining) return prev;
        return { ...prev, remainingSeconds: remaining };
      });
    }, 250);

    return () => window.clearInterval(intervalId);
  }, [isRestRunning, playRestChime, showToast]);

  const startRest = useCallback((seconds: number, exerciseName: string) => {
    const safeSeconds = Math.max(0, Math.round(seconds));
    if (safeSeconds <= 0) return;

    // Unlock audio context inside user interaction if possible.
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      audioCtxRef.current = createAudioContextSafe();
    } else if (audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume().catch(() => {
        // Ignore resume rejection.
      });
    }

    restEndTimeRef.current = Date.now() + safeSeconds * 1000;
    restMetaRef.current = { totalSeconds: safeSeconds, exerciseName };
    setRestTimer({
      remainingSeconds: safeSeconds,
      totalSeconds: safeSeconds,
      exerciseName,
      isRunning: true,
      muted: restMutedRef.current,
    });
  }, []);

  const adjustRest = useCallback((deltaSeconds: number) => {
    const endMs = restEndTimeRef.current;
    if (endMs === null) return;
    const nextEndMs = endMs + deltaSeconds * 1000;
    const nextRemaining = Math.ceil((nextEndMs - Date.now()) / 1000);
    if (nextRemaining <= 0) {
      restEndTimeRef.current = null;
      setRestTimer(null);
      return;
    }
    restEndTimeRef.current = nextEndMs;
    const nextTotal = Math.max(restMetaRef.current.totalSeconds, nextRemaining);
    restMetaRef.current = {
      ...restMetaRef.current,
      totalSeconds: nextTotal,
    };
    setRestTimer({
      remainingSeconds: nextRemaining,
      totalSeconds: nextTotal,
      exerciseName: restMetaRef.current.exerciseName,
      isRunning: true,
      muted: restMutedRef.current,
    });
  }, []);

  const skipRest = useCallback(() => {
    restEndTimeRef.current = null;
    setRestTimer(null);
  }, []);

  const toggleRestMute = useCallback(() => {
    const nextMuted = !restMutedRef.current;
    restMutedRef.current = nextMuted;
    setRestTimer((prev) => (prev ? { ...prev, muted: nextMuted } : null));
  }, []);

  const toggleTheme = useCallback(() => {
    updateState((prev) => ({
      ...prev,
      theme: prev.theme === 'light' ? 'dark' : 'light',
    }));
  }, [updateState]);

  const createProfile = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) {
        showToast('Podaj nazwę nowego profilu.', 'error');
        return;
      }
      const id = createId('profile');
      const newProfileData: ProfileData = {
        profile: {
          id,
          name: trimmed,
          defaultUnit: 'kg',
          progressionStyle: 'balanced',
          lastCompletedRoutineId: '',
          createdAt: new Date().toISOString(),
        },
        routines: [],
        workouts: [],
        nextPlan: null,
        customExercises: [],
      };
      updateState((prev) => ({
        ...prev,
        activeProfileId: id,
        activeWorkout: null,
        profiles: {
          ...prev.profiles,
          [id]: newProfileData,
        },
      }));
      skipRest();
      showToast(`Utworzono i włączono profil „${trimmed}”.`, 'success');
    },
    [showToast, skipRest, updateState],
  );

  const switchProfile = useCallback(
    (profileId: string) => {
      const target = stateRef.current.profiles[profileId];
      if (!target) {
        showToast('Nie znaleziono wybranego profilu.', 'error');
        return;
      }
      if (stateRef.current.activeProfileId === profileId) return;
      updateState((prev) => ({
        ...prev,
        activeProfileId: profileId,
        activeWorkout: null,
      }));
      skipRest();
      showToast(`Przełączono na profil „${target.profile.name}”.`, 'info');
    },
    [showToast, skipRest, updateState],
  );

  const renameProfile = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) {
        showToast('Nazwa profilu nie może być pusta.', 'error');
        return;
      }
      updateActiveProfileData((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          name: trimmed,
        },
      }));
      showToast('Zmieniono nazwę profilu.', 'success');
    },
    [showToast, updateActiveProfileData],
  );

  const setProgressionStyle = useCallback(
    (style: ProgressionStyle) => {
      updateActiveProfileData((prev) => {
        const nextPlan =
          prev.routines.length > 0
            ? computeNextPlanForPreferred(
                prev.routines,
                prev.workouts,
                prev.nextPlan?.routineId,
                prev.profile.lastCompletedRoutineId,
                style,
                prev.nextPlan?.basedOnWorkoutId,
              )
            : null;
        return {
          ...prev,
          profile: {
            ...prev.profile,
            progressionStyle: style,
          },
          nextPlan,
        };
      });
      const label =
        style === 'strength'
          ? 'Siła'
          : style === 'hypertrophy'
            ? 'Hipertrofia'
            : 'Zbalansowany';
      showToast(`Styl progresji: ${label}.`, 'success');
    },
    [showToast, updateActiveProfileData],
  );

  const installStarterSplit = useCallback(
    (splitId: string) => {
      const split = STARTER_SPLITS.find((s) => s.id === splitId);
      if (!split) {
        showToast('Nie znaleziono wybranego planu startowego.', 'error');
        return;
      }

      const now = new Date().toISOString();
      updateActiveProfileData((prev) => {
        const baseOrder =
          prev.routines.length === 0
            ? 0
            : Math.max(...prev.routines.map((r) => r.orderIndex)) + 1;
        const cloned: Routine[] = split.routines.map((template, idx) => ({
          id: createId('routine'),
          name: template.name,
          splitGroup: template.splitGroup,
          orderIndex: baseOrder + idx,
          notes: template.notes,
          exercises: template.exercises.map((ex) => ({ ...ex })),
          createdAt: now,
          updatedAt: now,
        }));
        const allRoutines = [...prev.routines, ...cloned];
        const nextPlan = computeNextPlanForPreferred(
          allRoutines,
          prev.workouts,
          cloned[0]?.id,
          prev.profile.lastCompletedRoutineId,
          prev.profile.progressionStyle,
        );
        return {
          ...prev,
          routines: allRoutines,
          nextPlan,
        };
      });

      showToast(`Zainstalowano plan „${split.name}”.`, 'success');
    },
    [showToast, updateActiveProfileData],
  );

  const saveRoutine = useCallback(
    (
      input: Omit<Routine, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
    ): Routine => {
      const now = new Date().toISOString();
      const currentData = getActiveProfileData(stateRef.current);
      const existing = input.id
        ? currentData.routines.find((r) => r.id === input.id)
        : undefined;

      const saved: Routine = {
        id: existing ? existing.id : createId('routine'),
        name: input.name.trim() || 'Nowy plan',
        splitGroup: input.splitGroup.trim() || 'Własny plan',
        orderIndex: input.orderIndex,
        notes: input.notes,
        exercises: input.exercises.map((ex) => ({ ...ex })),
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now,
      };

      updateActiveProfileData((prev) => {
        const nextRoutines = existing
          ? prev.routines.map((r) => (r.id === saved.id ? saved : r))
          : [...prev.routines, saved];
        const shouldRefreshPlan =
          !prev.nextPlan ||
          prev.nextPlan.routineId === saved.id ||
          nextRoutines.length === 1;
        const nextPlan = shouldRefreshPlan
          ? computeNextPlanForPreferred(
              nextRoutines,
              prev.workouts,
              saved.id,
              prev.profile.lastCompletedRoutineId,
              prev.profile.progressionStyle,
              prev.nextPlan?.basedOnWorkoutId,
            )
          : prev.nextPlan;

        return {
          ...prev,
          routines: nextRoutines,
          nextPlan,
        };
      });

      showToast(
        existing ? `Zapisano zmiany w „${saved.name}”.` : `Utworzono plan „${saved.name}”.`,
        'success',
      );
      return saved;
    },
    [showToast, updateActiveProfileData],
  );

  const deleteRoutine = useCallback(
    (routineId: string) => {
      updateActiveProfileData((prev) => {
        const nextRoutines = prev.routines.filter((r) => r.id !== routineId);
        const lastCompletedRoutineId =
          prev.profile.lastCompletedRoutineId === routineId
            ? ''
            : prev.profile.lastCompletedRoutineId;
        const nextPlan =
          nextRoutines.length === 0
            ? null
            : prev.nextPlan?.routineId === routineId || !prev.nextPlan
              ? generateNextTrainingDay(
                  nextRoutines,
                  prev.workouts,
                  lastCompletedRoutineId,
                  prev.profile.progressionStyle,
                )
              : prev.nextPlan;

        return {
          ...prev,
          profile: {
            ...prev.profile,
            lastCompletedRoutineId,
          },
          routines: nextRoutines,
          nextPlan,
        };
      });
      showToast('Usunięto plan treningowy.', 'info');
    },
    [showToast, updateActiveProfileData],
  );

  const importSharedRoutines = useCallback(
    (payload: SharedRoutinePayload): number => {
      if (!payload.routines.length) return 0;
      const now = new Date().toISOString();
      const count = payload.routines.length;

      updateActiveProfileData((prev) => {
        const baseOrder =
          prev.routines.length === 0
            ? 0
            : Math.max(...prev.routines.map((r) => r.orderIndex)) + 1;
        const cloned: Routine[] = payload.routines.map((item, idx) => ({
          id: createId('routine'),
          name: item.name,
          splitGroup: item.splitGroup || payload.title,
          orderIndex: baseOrder + idx,
          notes: item.notes,
          exercises: item.exercises.map((ex) => ({ ...ex })),
          createdAt: now,
          updatedAt: now,
        }));
        const allRoutines = [...prev.routines, ...cloned];
        const nextPlan = computeNextPlanForPreferred(
          allRoutines,
          prev.workouts,
          cloned[0]?.id,
          prev.profile.lastCompletedRoutineId,
          prev.profile.progressionStyle,
        );
        return {
          ...prev,
          routines: allRoutines,
          nextPlan,
        };
      });

      showToast(
        `Dodano ${count} ${pluralizeDays(count)} z planu „${payload.title}”.`,
        'success',
      );
      return count;
    },
    [showToast, updateActiveProfileData],
  );

  const regenerateNextPlan = useCallback(
    (preferredRoutineId?: string) => {
      updateActiveProfileData((prev) => {
        if (prev.routines.length === 0) {
          return { ...prev, nextPlan: null };
        }
        const nextPlan = computeNextPlanForPreferred(
          prev.routines,
          prev.workouts,
          preferredRoutineId,
          prev.profile.lastCompletedRoutineId,
          prev.profile.progressionStyle,
        );
        return {
          ...prev,
          nextPlan,
        };
      });
    },
    [updateActiveProfileData],
  );

  const startWorkoutFromRoutine = useCallback(
    (routineId: string, useNextTargets = true) => {
      const profileData = getActiveProfileData(stateRef.current);
      const routine = profileData.routines.find((r) => r.id === routineId);
      if (!routine) {
        showToast('Nie znaleziono wybranego planu.', 'error');
        return;
      }

      const matchingNextPlan = useNextTargets
        ? buildPlanForRoutine(
            routine,
            profileData.workouts,
            profileData.profile.progressionStyle,
          )
        : null;

      const loggedExercises: LoggedExercise[] = routine.exercises.map((ex) => {
        const nextEx = matchingNextPlan?.exercises.find(
          (ne) => ne.exerciseId === ex.exerciseId,
        );
        const prevSets = findLatestLoggedSets(profileData.workouts, ex.exerciseId);
        const prevWorking = prevSets.filter((s) => s.setType !== 'warmup');
        const prevSource = prevWorking.length > 0 ? prevWorking : prevSets;

        const setsCount = Math.max(1, nextEx?.targetSets ?? ex.targetSets);
        const sets: LoggedSet[] = Array.from({ length: setsCount }, (_, idx) => {
          if (nextEx) {
            return {
              id: createId('set'),
              setNumber: idx + 1,
              weightKg: nextEx.targetWeightKg,
              reps: nextEx.targetReps,
              rir: nextEx.targetRir,
              tempo: nextEx.tempo,
              setType: 'normal',
              completed: false,
            };
          }
          const prevSet =
            prevSource[idx] ?? prevSource[prevSource.length - 1] ?? undefined;
          if (prevSet) {
            return {
              id: createId('set'),
              setNumber: idx + 1,
              weightKg: prevSet.weightKg,
              reps: prevSet.reps,
              rir: prevSet.rir,
              tempo: ex.tempo || prevSet.tempo,
              setType: 'normal',
              completed: false,
            };
          }
          return {
            id: createId('set'),
            setNumber: idx + 1,
            weightKg: ex.startingWeightKg ?? 0,
            reps: ex.repRangeMin,
            rir: ex.targetRir,
            tempo: ex.tempo,
            setType: 'normal',
            completed: false,
          };
        });

        return {
          id: createId('lex'),
          exerciseId: ex.exerciseId,
          name: ex.name,
          muscleGroup: ex.muscleGroup,
          tempo: nextEx?.tempo ?? ex.tempo,
          repRangeMin: ex.repRangeMin,
          repRangeMax: ex.repRangeMax,
          targetRir: nextEx?.targetRir ?? ex.targetRir,
          weightStepKg: ex.weightStepKg,
          restSeconds: ex.restSeconds,
          sets,
        };
      });

      const workoutState: ActiveWorkoutState = {
        routineId: routine.id,
        routineName: routine.name,
        startedAt: new Date().toISOString(),
        notes: '',
        exercises: loggedExercises,
      };

      updateState((prev) => ({
        ...prev,
        activeWorkout: workoutState,
      }));
      skipRest();
      setActiveTab('workout');
      showToast(`Rozpoczęto: ${routine.name}`, 'success');
    },
    [showToast, skipRest, updateState],
  );

  const startEmptyWorkout = useCallback(() => {
    const workoutState: ActiveWorkoutState = {
      routineId: 'custom',
      routineName: 'Szybki trening',
      startedAt: new Date().toISOString(),
      notes: '',
      exercises: [],
    };
    updateState((prev) => ({
      ...prev,
      activeWorkout: workoutState,
    }));
    skipRest();
    setActiveTab('workout');
    showToast('Rozpoczęto pusty trening.', 'info');
  }, [showToast, skipRest, updateState]);

  const cancelActiveWorkout = useCallback(() => {
    updateState((prev) => ({
      ...prev,
      activeWorkout: null,
    }));
    skipRest();
    showToast('Anulowano aktywny trening.', 'info');
  }, [skipRest, updateState]);

  const updateWorkoutNotes = useCallback(
    (notes: string) => {
      updateState((prev) => {
        if (!prev.activeWorkout) return prev;
        return {
          ...prev,
          activeWorkout: {
            ...prev.activeWorkout,
            notes,
          },
        };
      });
    },
    [updateState],
  );

  const addExerciseToActiveWorkout = useCallback(
    (exercise: ExerciseDefinition) => {
      updateState((prev) => {
        if (!prev.activeWorkout) return prev;
        const profileData = getActiveProfileData(prev);
        const prevSets = findLatestLoggedSets(profileData.workouts, exercise.id);
        const prevWorking = prevSets.filter((s) => s.setType !== 'warmup');
        const templateSet = prevWorking[0] ?? prevSets[0];

        const initialSet: LoggedSet = {
          id: createId('set'),
          setNumber: 1,
          weightKg: templateSet?.weightKg ?? 0,
          reps: templateSet?.reps ?? exercise.defaultRepMin,
          rir: templateSet?.rir ?? exercise.defaultRir,
          tempo: exercise.defaultTempo,
          setType: 'normal',
          completed: false,
        };

        const newExercise: LoggedExercise = {
          id: createId('lex'),
          exerciseId: exercise.id,
          name: exercise.name,
          muscleGroup: exercise.muscleGroup,
          tempo: exercise.defaultTempo,
          repRangeMin: exercise.defaultRepMin,
          repRangeMax: exercise.defaultRepMax,
          targetRir: exercise.defaultRir,
          weightStepKg: exercise.weightStepKg,
          restSeconds: exercise.defaultRestSeconds,
          sets: [initialSet],
        };

        return {
          ...prev,
          activeWorkout: {
            ...prev.activeWorkout,
            exercises: [...prev.activeWorkout.exercises, newExercise],
          },
        };
      });
      showToast(`Dodano „${exercise.name}”.`, 'success');
    },
    [showToast, updateState],
  );

  const removeExerciseFromActiveWorkout = useCallback(
    (loggedExerciseId: string) => {
      updateState((prev) => {
        if (!prev.activeWorkout) return prev;
        return {
          ...prev,
          activeWorkout: {
            ...prev.activeWorkout,
            exercises: prev.activeWorkout.exercises.filter(
              (ex) => ex.id !== loggedExerciseId,
            ),
          },
        };
      });
    },
    [updateState],
  );

  const updateActiveExerciseTempo = useCallback(
    (loggedExerciseId: string, tempo: string) => {
      updateState((prev) => {
        if (!prev.activeWorkout) return prev;
        return {
          ...prev,
          activeWorkout: {
            ...prev.activeWorkout,
            exercises: prev.activeWorkout.exercises.map((ex) => {
              if (ex.id !== loggedExerciseId) return ex;
              return {
                ...ex,
                tempo,
                sets: ex.sets.map((s) => (s.completed ? s : { ...s, tempo })),
              };
            }),
          },
        };
      });
    },
    [updateState],
  );

  const addSetToActiveExercise = useCallback(
    (loggedExerciseId: string) => {
      updateState((prev) => {
        if (!prev.activeWorkout) return prev;
        return {
          ...prev,
          activeWorkout: {
            ...prev.activeWorkout,
            exercises: prev.activeWorkout.exercises.map((ex) => {
              if (ex.id !== loggedExerciseId) return ex;
              const last = ex.sets[ex.sets.length - 1];
              const newSet: LoggedSet = {
                id: createId('set'),
                setNumber: ex.sets.length + 1,
                weightKg: last?.weightKg ?? 0,
                reps: last?.reps ?? ex.repRangeMin,
                rir: last?.rir ?? ex.targetRir,
                tempo: last?.tempo ?? ex.tempo,
                setType: 'normal',
                completed: false,
              };
              return {
                ...ex,
                sets: [...ex.sets, newSet],
              };
            }),
          },
        };
      });
    },
    [updateState],
  );

  const removeSetFromActiveExercise = useCallback(
    (loggedExerciseId: string, setId: string) => {
      updateState((prev) => {
        if (!prev.activeWorkout) return prev;
        return {
          ...prev,
          activeWorkout: {
            ...prev.activeWorkout,
            exercises: prev.activeWorkout.exercises.map((ex) => {
              if (ex.id !== loggedExerciseId) return ex;
              if (ex.sets.length <= 1) return ex;
              return {
                ...ex,
                sets: renumberSets(ex.sets.filter((s) => s.id !== setId)),
              };
            }),
          },
        };
      });
    },
    [updateState],
  );

  const updateActiveSet = useCallback(
    (loggedExerciseId: string, setId: string, patch: Partial<LoggedSet>) => {
      let restToStart: { seconds: number; exerciseName: string } | null = null;

      updateState((prev) => {
        if (!prev.activeWorkout) return prev;
        const nextExercises = prev.activeWorkout.exercises.map((ex) => {
          if (ex.id !== loggedExerciseId) return ex;
          const nextSets = ex.sets.map((s) => {
            if (s.id !== setId) return s;
            const updated: LoggedSet = {
              ...s,
              ...patch,
            };
            if (patch.weightKg !== undefined) {
              updated.weightKg = Math.max(
                0,
                Number.isFinite(patch.weightKg) ? patch.weightKg : 0,
              );
            }
            if (patch.reps !== undefined) {
              updated.reps = Math.max(
                0,
                Number.isFinite(patch.reps) ? Math.round(patch.reps) : 0,
              );
            }
            if (patch.rir !== undefined) {
              updated.rir = Math.min(
                10,
                Math.max(0, Number.isFinite(patch.rir) ? patch.rir : 0),
              );
            }
            if (!s.completed && updated.completed && ex.restSeconds > 0) {
              restToStart = {
                seconds: ex.restSeconds,
                exerciseName: ex.name,
              };
            }
            return updated;
          });
          return { ...ex, sets: nextSets };
        });

        return {
          ...prev,
          activeWorkout: {
            ...prev.activeWorkout,
            exercises: nextExercises,
          },
        };
      });

      if (restToStart !== null) {
        const trigger = restToStart as { seconds: number; exerciseName: string };
        startRest(trigger.seconds, trigger.exerciseName);
      }
    },
    [startRest, updateState],
  );

  const cycleSetType = useCallback(
    (loggedExerciseId: string, setId: string) => {
      updateState((prev) => {
        if (!prev.activeWorkout) return prev;
        return {
          ...prev,
          activeWorkout: {
            ...prev.activeWorkout,
            exercises: prev.activeWorkout.exercises.map((ex) => {
              if (ex.id !== loggedExerciseId) return ex;
              return {
                ...ex,
                sets: ex.sets.map((s) =>
                  s.id === setId ? { ...s, setType: nextSetType(s.setType) } : s,
                ),
              };
            }),
          },
        };
      });
    },
    [updateState],
  );

  const applyVoiceSet = useCallback(
    (
      parsed: ParsedVoiceSet,
      targetLoggedExerciseId?: string,
    ): { applied: boolean; message: string } => {
      const currentState = stateRef.current;
      if (!currentState.activeWorkout) {
        return {
          applied: false,
          message: 'Najpierw rozpocznij trening, aby zapisać serię.',
        };
      }

      if (
        parsed.weightKg === undefined &&
        parsed.reps === undefined &&
        parsed.rir === undefined &&
        parsed.tempo === undefined
      ) {
        return {
          applied: false,
          message:
            'Nie rozpoznano parametrów serii. Podaj np. „80 kg 8 powtórzeń zapas 2”.',
        };
      }

      const profileData = getActiveProfileData(currentState);
      const activeWorkout = currentState.activeWorkout;

      let targetExercise: LoggedExercise | undefined;
      let shouldAppendNewExercise = false;

      if (targetLoggedExerciseId) {
        targetExercise = activeWorkout.exercises.find(
          (ex) => ex.id === targetLoggedExerciseId,
        );
      }
      if (!targetExercise && parsed.exerciseId) {
        targetExercise = activeWorkout.exercises.find(
          (ex) => ex.exerciseId === parsed.exerciseId,
        );
      }
      if (!targetExercise && parsed.exerciseId) {
        const catalogDef = findExerciseById(
          parsed.exerciseId,
          profileData.customExercises,
        );
        if (catalogDef) {
          shouldAppendNewExercise = true;
          targetExercise = {
            id: createId('lex'),
            exerciseId: catalogDef.id,
            name: catalogDef.name,
            muscleGroup: catalogDef.muscleGroup,
            tempo: parsed.tempo || catalogDef.defaultTempo,
            repRangeMin: catalogDef.defaultRepMin,
            repRangeMax: catalogDef.defaultRepMax,
            targetRir: catalogDef.defaultRir,
            weightStepKg: catalogDef.weightStepKg,
            restSeconds: catalogDef.defaultRestSeconds,
            sets: [],
          };
        }
      }
      if (!targetExercise && activeWorkout.exercises.length > 0) {
        targetExercise =
          activeWorkout.exercises.find((ex) => ex.sets.some((s) => !s.completed)) ??
          activeWorkout.exercises[activeWorkout.exercises.length - 1];
      }

      if (!targetExercise) {
        return {
          applied: false,
          message:
            'Nie znaleziono ćwiczenia. Dodaj je do treningu lub podaj jego nazwę.',
        };
      }

      const setsCount = Math.max(1, Math.min(10, Math.round(parsed.setsCount || 1)));
      const updatedSets = targetExercise.sets.map((s) => ({ ...s }));
      let remaining = setsCount;

      // First fill uncompleted working sets, then any remaining uncompleted sets.
      const fillIndices: number[] = [];
      for (let i = 0; i < updatedSets.length; i += 1) {
        if (!updatedSets[i].completed && updatedSets[i].setType !== 'warmup') {
          fillIndices.push(i);
        }
      }
      for (let i = 0; i < updatedSets.length; i += 1) {
        if (!updatedSets[i].completed && updatedSets[i].setType === 'warmup') {
          fillIndices.push(i);
        }
      }

      for (const idx of fillIndices) {
        if (remaining <= 0) break;
        const current = updatedSets[idx];
        updatedSets[idx] = {
          ...current,
          weightKg:
            parsed.weightKg !== undefined
              ? Math.max(0, parsed.weightKg)
              : current.weightKg,
          reps:
            parsed.reps !== undefined
              ? Math.max(0, Math.round(parsed.reps))
              : current.reps,
          rir:
            parsed.rir !== undefined
              ? Math.min(10, Math.max(0, parsed.rir))
              : current.rir,
          tempo: parsed.tempo || current.tempo,
          completed: true,
        };
        remaining -= 1;
      }

      while (remaining > 0) {
        const last = updatedSets[updatedSets.length - 1];
        updatedSets.push({
          id: createId('set'),
          setNumber: updatedSets.length + 1,
          weightKg:
            parsed.weightKg !== undefined
              ? Math.max(0, parsed.weightKg)
              : last?.weightKg ?? 0,
          reps:
            parsed.reps !== undefined
              ? Math.max(0, Math.round(parsed.reps))
              : last?.reps ?? targetExercise.repRangeMin,
          rir:
            parsed.rir !== undefined
              ? Math.min(10, Math.max(0, parsed.rir))
              : last?.rir ?? targetExercise.targetRir,
          tempo: parsed.tempo || last?.tempo || targetExercise.tempo,
          setType: 'normal',
          completed: true,
        });
        remaining -= 1;
      }

      const finalExercise: LoggedExercise = {
        ...targetExercise,
        sets: renumberSets(updatedSets),
      };

      updateState((prev) => {
        if (!prev.activeWorkout) return prev;
        const nextExercises = shouldAppendNewExercise
          ? [...prev.activeWorkout.exercises, finalExercise]
          : prev.activeWorkout.exercises.map((ex) =>
              ex.id === finalExercise.id ? finalExercise : ex,
            );
        return {
          ...prev,
          activeWorkout: {
            ...prev.activeWorkout,
            exercises: nextExercises,
          },
        };
      });

      if (finalExercise.restSeconds > 0) {
        startRest(finalExercise.restSeconds, finalExercise.name);
      }

      const message = formatVoiceSummary(finalExercise.name, setsCount, parsed);
      showToast(message, 'success');
      return { applied: true, message };
    },
    [showToast, startRest, updateState],
  );

  const finishWorkout = useCallback((): FinishWorkoutResult | null => {
    const currentState = stateRef.current;
    const activeWorkout = currentState.activeWorkout;
    if (!activeWorkout) return null;

    const profileData = getActiveProfileData(currentState);
    const priorWorkoutsSorted = sortWorkoutsNewestFirst(profileData.workouts);

    const completedExercises: LoggedExercise[] = [];
    for (const ex of activeWorkout.exercises) {
      const doneSets = renumberSets(ex.sets.filter((s) => s.completed));
      if (doneSets.length === 0) continue;

      const historyForExercise: LoggedExercise[] = [];
      for (const prevWorkout of priorWorkoutsSorted) {
        const match = prevWorkout.exercises.find(
          (pe) => pe.exerciseId === ex.exerciseId,
        );
        if (match && match.sets.some((s) => s.completed)) {
          historyForExercise.push(match);
        }
      }

      const nextPrescription = computeExerciseProgression(
        {
          exerciseId: ex.exerciseId,
          name: ex.name,
          repRangeMin: ex.repRangeMin,
          repRangeMax: ex.repRangeMax,
          targetRir: ex.targetRir,
          tempo: ex.tempo,
          weightStepKg: ex.weightStepKg,
        },
        doneSets,
        historyForExercise,
        profileData.profile.progressionStyle,
      );

      completedExercises.push({
        ...ex,
        sets: doneSets,
        nextPrescription,
      });
    }

    if (completedExercises.length === 0) {
      showToast(
        'Zaznacz co najmniej jedną ukończoną serię przed zakończeniem treningu.',
        'error',
      );
      return null;
    }

    let totalVolumeKg = 0;
    let totalSets = 0;
    let totalReps = 0;
    for (const ex of completedExercises) {
      const workingSets = ex.sets.filter((s) => s.setType !== 'warmup');
      const countSets = workingSets.length > 0 ? workingSets : ex.sets;
      for (const set of countSets) {
        totalSets += 1;
        totalReps += set.reps;
        totalVolumeKg += set.weightKg * set.reps;
      }
    }
    totalVolumeKg = roundToStep(totalVolumeKg, 0.5);

    const finishedAt = new Date().toISOString();
    const startMs = Date.parse(activeWorkout.startedAt);
    const durationSeconds = Number.isNaN(startMs)
      ? 0
      : Math.max(0, Math.round((Date.parse(finishedAt) - startMs) / 1000));

    const workoutBase: Omit<Workout, 'personalRecords'> = {
      id: createId('workout'),
      routineId: activeWorkout.routineId,
      routineName: activeWorkout.routineName,
      startedAt: activeWorkout.startedAt,
      finishedAt,
      durationSeconds,
      totalVolumeKg,
      totalSets,
      totalReps,
      notes: activeWorkout.notes.trim(),
      exercises: completedExercises,
    };

    const personalRecords = detectPersonalRecords(
      workoutBase,
      profileData.workouts,
    );
    const finishedWorkout: Workout = {
      ...workoutBase,
      personalRecords,
    };

    const updatedWorkouts = [finishedWorkout, ...profileData.workouts];
    const routineExists = profileData.routines.some(
      (r) => r.id === activeWorkout.routineId,
    );
    const nextLastCompletedRoutineId = routineExists
      ? activeWorkout.routineId
      : profileData.profile.lastCompletedRoutineId;

    const nextPlan = generateNextTrainingDay(
      profileData.routines,
      updatedWorkouts,
      nextLastCompletedRoutineId,
      profileData.profile.progressionStyle,
      finishedWorkout.id,
    );

    const snapshot = createProgressSnapshot(
      finishedWorkout,
      updatedWorkouts,
      profileData.routines,
      nextPlan,
      profileData.profile.name,
    );

    updateState((prev) => {
      const currentProfileData = getActiveProfileData(prev);
      const existingSnapshots = currentProfileData.progressSnapshots ?? [];
      return {
        ...prev,
        activeWorkout: null,
        profiles: {
          ...prev.profiles,
          [currentProfileData.profile.id]: {
            ...currentProfileData,
            profile: {
              ...currentProfileData.profile,
              lastCompletedRoutineId: nextLastCompletedRoutineId,
            },
            workouts: updatedWorkouts,
            nextPlan,
            progressSnapshots: [snapshot, ...existingSnapshots].slice(0, 50),
          },
        },
      };
    });

    skipRest();
    showToast('Trening zapisany! AI zaktualizowało Twój progres.', 'success');
    return {
      workout: finishedWorkout,
      nextPlan,
      snapshot,
    };
  }, [showToast, skipRest, updateState]);

  const resetActiveProfileHistory = useCallback(() => {
    updateState((prev) => {
      const currentProfileData = getActiveProfileData(prev);
      const freshNextPlan = generateNextTrainingDay(
        currentProfileData.routines,
        [],
        '',
        currentProfileData.profile.progressionStyle,
      );
      return {
        ...prev,
        activeWorkout: null,
        profiles: {
          ...prev.profiles,
          [currentProfileData.profile.id]: {
            ...currentProfileData,
            profile: {
              ...currentProfileData.profile,
              lastCompletedRoutineId: '',
            },
            workouts: [],
            progressSnapshots: [],
            nextPlan: freshNextPlan,
          },
        },
      };
    });
    skipRest();
    showToast('Zaczynasz od nowa — historia wyczyszczona.', 'info');
  }, [showToast, skipRest, updateState]);

  const deleteWorkout = useCallback(
    (workoutId: string) => {
      updateActiveProfileData((prev) => {
        const nextWorkouts = prev.workouts.filter((w) => w.id !== workoutId);
        const nextPlan =
          prev.routines.length === 0
            ? null
            : prev.nextPlan?.basedOnWorkoutId === workoutId
              ? generateNextTrainingDay(
                  prev.routines,
                  nextWorkouts,
                  prev.profile.lastCompletedRoutineId,
                  prev.profile.progressionStyle,
                )
              : prev.nextPlan;

        return {
          ...prev,
          workouts: nextWorkouts,
          nextPlan,
        };
      });
      showToast('Usunięto trening z historii.', 'info');
    },
    [showToast, updateActiveProfileData],
  );

  const addCustomExercise = useCallback(
    (
      exercise: Omit<ExerciseDefinition, 'id' | 'isCustom'>,
    ): ExerciseDefinition => {
      const created: ExerciseDefinition = {
        ...exercise,
        id: createId('custom'),
        name: exercise.name.trim(),
        aliases: exercise.aliases.map((a) => a.trim()).filter(Boolean),
        isCustom: true,
      };
      updateActiveProfileData((prev) => ({
        ...prev,
        customExercises: [...prev.customExercises, created],
      }));
      showToast(`Dodano ćwiczenie „${created.name}”.`, 'success');
      return created;
    },
    [showToast, updateActiveProfileData],
  );

  const exportBackupJson = useCallback((): string => {
    return exportAppBackup(stateRef.current);
  }, []);

  const importBackupJson = useCallback(
    (jsonText: string) => {
      try {
        const restored = parseAppBackup(jsonText);
        updateState(() => restored);
        skipRest();
        showToast('Przywrócono kopię zapasową.', 'success');
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Nie udało się wczytać kopii zapasowej.';
        showToast(message, 'error');
        throw err instanceof Error ? err : new Error(message);
      }
    },
    [showToast, skipRest, updateState],
  );

  const activeProfileData = useMemo(
    () => getActiveProfileData(appState),
    [appState],
  );

  const profiles = useMemo(
    () => Object.values(appState.profiles).map((pd) => pd.profile),
    [appState.profiles],
  );

  const allExercises = useMemo(
    () => [...EXERCISE_CATALOG, ...activeProfileData.customExercises],
    [activeProfileData.customExercises],
  );

  const getPreviousSetsForExercise = useCallback(
    (exerciseId: string): LoggedSet[] => {
      return findLatestLoggedSets(activeProfileData.workouts, exerciseId);
    },
    [activeProfileData.workouts],
  );

  const getExerciseHistory = useCallback(
    (exerciseId: string): ExerciseHistoryEntry[] => {
      const sorted = sortWorkoutsNewestFirst(activeProfileData.workouts);
      const entries: ExerciseHistoryEntry[] = [];

      for (const workout of sorted) {
        const exercise = workout.exercises.find(
          (ex) => ex.exerciseId === exerciseId,
        );
        if (!exercise) continue;

        const completed = exercise.sets.filter((s) => s.completed);
        if (completed.length === 0) continue;

        const working = completed.filter((s) => s.setType !== 'warmup');
        const pool = working.length > 0 ? working : completed;

        let bestE1rm = 0;
        let maxWeight = 0;
        let totalVolume = 0;
        for (const set of pool) {
          const e1rm = estimate1RM(set.weightKg, set.reps);
          if (e1rm > bestE1rm) bestE1rm = e1rm;
          if (set.weightKg > maxWeight) maxWeight = set.weightKg;
          totalVolume += set.weightKg * set.reps;
        }

        entries.push({
          date: workout.finishedAt,
          workoutId: workout.id,
          routineName: workout.routineName,
          exercise,
          bestE1rm: Math.round(bestE1rm * 10) / 10,
          maxWeight,
          totalVolume: Math.round(totalVolume * 10) / 10,
        });
      }

      return entries;
    },
    [activeProfileData.workouts],
  );

  const getPlanForRoutine = useCallback(
    (routineId: string): NextPlan | null => {
      const routine = activeProfileData.routines.find((r) => r.id === routineId);
      if (!routine) return null;
      return buildPlanForRoutine(
        routine,
        activeProfileData.workouts,
        activeProfileData.profile.progressionStyle,
      );
    },
    [
      activeProfileData.routines,
      activeProfileData.workouts,
      activeProfileData.profile.progressionStyle,
    ],
  );

  const progressSnapshots = useMemo(
    () => activeProfileData.progressSnapshots ?? [],
    [activeProfileData.progressSnapshots],
  );

  const aiReport = useMemo(
    () =>
      analyzeProfileProgress(
        activeProfileData.workouts,
        activeProfileData.routines,
        activeProfileData.nextPlan,
        activeProfileData.profile.name,
      ),
    [
      activeProfileData.workouts,
      activeProfileData.routines,
      activeProfileData.nextPlan,
      activeProfileData.profile.name,
    ],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      isReady,
      activeTab,
      setActiveTab,
      theme: appState.theme,
      toggleTheme,
      profiles,
      activeProfile: activeProfileData.profile,
      createProfile,
      switchProfile,
      renameProfile,
      setProgressionStyle,
      routines: activeProfileData.routines,
      workouts: activeProfileData.workouts,
      nextPlan: activeProfileData.nextPlan,
      progressSnapshots,
      aiReport,
      customExercises: activeProfileData.customExercises,
      allExercises,
      resetActiveProfileHistory,
      activeWorkout: appState.activeWorkout,
      elapsedSeconds,
      restTimer,
      startRest,
      adjustRest,
      skipRest,
      toggleRestMute,
      toast,
      showToast,
      installStarterSplit,
      saveRoutine,
      deleteRoutine,
      importSharedRoutines,
      regenerateNextPlan,
      startWorkoutFromRoutine,
      startEmptyWorkout,
      cancelActiveWorkout,
      updateWorkoutNotes,
      addExerciseToActiveWorkout,
      removeExerciseFromActiveWorkout,
      updateActiveExerciseTempo,
      addSetToActiveExercise,
      removeSetFromActiveExercise,
      updateActiveSet,
      cycleSetType,
      applyVoiceSet,
      finishWorkout,
      deleteWorkout,
      addCustomExercise,
      exportBackupJson,
      importBackupJson,
      getPreviousSetsForExercise,
      getExerciseHistory,
      getPlanForRoutine,
    }),
    [
      activeProfileData,
      activeTab,
      addCustomExercise,
      addExerciseToActiveWorkout,
      addSetToActiveExercise,
      adjustRest,
      aiReport,
      allExercises,
      appState.activeWorkout,
      appState.theme,
      applyVoiceSet,
      cancelActiveWorkout,
      createProfile,
      cycleSetType,
      deleteRoutine,
      deleteWorkout,
      elapsedSeconds,
      exportBackupJson,
      finishWorkout,
      getExerciseHistory,
      getPlanForRoutine,
      getPreviousSetsForExercise,
      importBackupJson,
      importSharedRoutines,
      installStarterSplit,
      isReady,
      profiles,
      progressSnapshots,
      regenerateNextPlan,
      removeExerciseFromActiveWorkout,
      removeSetFromActiveExercise,
      renameProfile,
      resetActiveProfileHistory,
      restTimer,
      saveRoutine,
      setProgressionStyle,
      showToast,
      skipRest,
      startEmptyWorkout,
      startRest,
      startWorkoutFromRoutine,
      switchProfile,
      toast,
      toggleRestMute,
      toggleTheme,
      updateActiveExerciseTempo,
      updateActiveSet,
      updateWorkoutNotes,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp musi być używany wewnątrz AppProvider.');
  }
  return ctx;
}
