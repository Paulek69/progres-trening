export type MuscleGroup =
  | 'Klatka'
  | 'Plecy'
  | 'Nogi'
  | 'Pośladki'
  | 'Barki'
  | 'Biceps'
  | 'Triceps'
  | 'Brzuch'
  | 'Inne';

export type SetType = 'normal' | 'warmup' | 'drop';

export type ProgressionAction =
  | 'increase_weight'
  | 'increase_reps'
  | 'hold'
  | 'deload'
  | 'tempo_fix';

export type ProgressionStyle = 'balanced' | 'strength' | 'hypertrophy';

export type AppTab = 'workout' | 'routines' | 'history' | 'exercises';

export interface ExerciseDefinition {
  id: string;
  name: string;
  aliases: string[];
  muscleGroup: MuscleGroup;
  equipment: string;
  defaultRepMin: number;
  defaultRepMax: number;
  defaultRir: number;
  defaultTempo: string;
  weightStepKg: number;
  defaultRestSeconds: number;
  isCustom?: boolean;
}

export interface RoutineExercise {
  exerciseId: string;
  name: string;
  muscleGroup: MuscleGroup;
  targetSets: number;
  repRangeMin: number;
  repRangeMax: number;
  targetRir: number;
  tempo: string;
  weightStepKg: number;
  restSeconds: number;
  startingWeightKg?: number;
}

export interface Routine {
  id: string;
  name: string;
  splitGroup: string;
  orderIndex: number;
  notes: string;
  exercises: RoutineExercise[];
  createdAt: string;
  updatedAt: string;
}

export interface LoggedSet {
  id: string;
  setNumber: number;
  weightKg: number;
  reps: number;
  rir: number;
  tempo: string;
  setType: SetType;
  completed: boolean;
}

export interface ProgressionRecommendation {
  action: ProgressionAction;
  targetWeightKg: number;
  targetReps: number;
  targetRir: number;
  tempo: string;
  deltaLabel: string;
  reason: string;
}

export interface LoggedExercise {
  id: string;
  exerciseId: string;
  name: string;
  muscleGroup: MuscleGroup;
  tempo: string;
  repRangeMin: number;
  repRangeMax: number;
  targetRir: number;
  weightStepKg: number;
  restSeconds: number;
  sets: LoggedSet[];
  nextPrescription?: ProgressionRecommendation;
}

export interface PersonalRecord {
  exerciseId: string;
  exerciseName: string;
  type: 'weight' | 'e1rm' | 'volume';
  value: number;
  previousValue: number;
}

export interface Workout {
  id: string;
  routineId: string;
  routineName: string;
  startedAt: string;
  finishedAt: string;
  durationSeconds: number;
  totalVolumeKg: number;
  totalSets: number;
  totalReps: number;
  notes: string;
  exercises: LoggedExercise[];
  personalRecords: PersonalRecord[];
}

export interface NextPlanExercise {
  exerciseId: string;
  name: string;
  muscleGroup: MuscleGroup;
  targetSets: number;
  targetWeightKg: number;
  targetReps: number;
  repRangeMin: number;
  repRangeMax: number;
  targetRir: number;
  tempo: string;
  weightStepKg: number;
  restSeconds: number;
  action: ProgressionAction;
  deltaLabel: string;
  reason: string;
  previousSummary: string;
}

export interface NextPlan {
  basedOnWorkoutId: string;
  routineId: string;
  routineName: string;
  splitGroup: string;
  summaryNote: string;
  exercises: NextPlanExercise[];
  generatedAt: string;
}

export type ProgressTrend = 'start' | 'rising' | 'steady' | 'fatigue';

export interface ExerciseProgressSummary {
  exerciseId: string;
  name: string;
  muscleGroup: MuscleGroup;
  sessionsCount: number;
  firstE1rm: number;
  latestE1rm: number;
  latestBestWeightKg: number;
  latestBestReps: number;
  deltaPercent: number;
  deltaKg: number;
  statusLabel: string;
}

export interface ProgressSnapshot {
  id: string;
  createdAt: string;
  workoutId: string;
  routineName: string;
  totalWorkouts: number;
  strengthChangePercent: number;
  trend: ProgressTrend;
  headline: string;
  insights: string[];
  avgRir: number | null;
}

export interface UserProfile {
  id: string;
  name: string;
  defaultUnit: 'kg' | 'lb';
  progressionStyle: ProgressionStyle;
  lastCompletedRoutineId: string;
  createdAt: string;
}

export interface ProfileData {
  profile: UserProfile;
  routines: Routine[];
  workouts: Workout[];
  nextPlan: NextPlan | null;
  customExercises: ExerciseDefinition[];
  progressSnapshots?: ProgressSnapshot[];
}

export interface SharedRoutinePayload {
  v: 1;
  author: string;
  title: string;
  description: string;
  routines: Array<
    Pick<Routine, 'name' | 'splitGroup' | 'orderIndex' | 'notes' | 'exercises'>
  >;
}

export interface ParsedVoiceSet {
  exerciseId?: string;
  exerciseName?: string;
  weightKg?: number;
  reps?: number;
  rir?: number;
  tempo?: string;
  setsCount: number;
  confidence: 'high' | 'medium' | 'low';
  rawTranscript: string;
}

export interface ActiveWorkoutState {
  routineId: string;
  routineName: string;
  startedAt: string;
  notes: string;
  exercises: LoggedExercise[];
}
