import { describe, expect, it } from 'vitest';
import {
  analyzeProfileProgress,
  createProgressSnapshot,
  getExerciseTechniqueTip,
} from '../aiCoach';
import { buildOliwkaProfileData, buildPawelProfileData } from '../../data/importedPlans';
import type { Workout } from '../../types/workout';

function makeWorkout(
  id: string,
  daysAgo: number,
  exerciseId: string,
  name: string,
  weightKg: number,
  reps: number,
  rir: number,
): Workout {
  const finishedAt = new Date(Date.now() - daysAgo * 86400 * 1000).toISOString();
  return {
    id,
    routineId: 'pawel-t1',
    routineName: 'Trening 1',
    startedAt: finishedAt,
    finishedAt,
    durationSeconds: 3000,
    totalVolumeKg: weightKg * reps * 3,
    totalSets: 3,
    totalReps: reps * 3,
    notes: '',
    personalRecords: [],
    exercises: [
      {
        id: `${id}-e1`,
        exerciseId,
        name,
        muscleGroup: 'Nogi',
        tempo: '3-1-1-0',
        repRangeMin: 8,
        repRangeMax: 10,
        targetRir: 2,
        weightStepKg: 5,
        restSeconds: 120,
        sets: [
          {
            id: `${id}-s1`,
            setNumber: 1,
            weightKg,
            reps,
            rir,
            tempo: '3-1-1-0',
            setType: 'normal',
            completed: true,
          },
        ],
      },
    ],
  };
}

describe('aiCoach', () => {
  it('returns clean fresh-start report when workouts are empty', () => {
    const pawel = buildPawelProfileData();
    const report = analyzeProfileProgress([], pawel.routines, pawel.nextPlan, 'Paweł');

    expect(report.trend).toBe('start');
    expect(report.totalWorkouts).toBe(0);
    expect(report.strengthChangePercent).toBe(0);
    expect(report.avgRir).toBeNull();
    expect(report.insights.length).toBeGreaterThanOrEqual(2);
  });

  it('detects rising strength and creates persisted ProgressSnapshot', () => {
    const pawel = buildPawelProfileData();
    const w1 = makeWorkout('w1', 7, 'leg-press', 'Wypychanie nóg na suwnicy', 80, 8, 2);
    const w2 = makeWorkout('w2', 1, 'leg-press', 'Wypychanie nóg na suwnicy', 90, 9, 2);
    const report = analyzeProfileProgress([w2, w1], pawel.routines, pawel.nextPlan, 'Paweł');

    expect(report.trend).toBe('rising');
    expect(report.strengthChangePercent).toBeGreaterThan(10);
    expect(report.topExercises[0].exerciseId).toBe('leg-press');

    const snapshot = createProgressSnapshot(w2, [w2, w1], pawel.routines, pawel.nextPlan, 'Paweł');
    expect(snapshot.workoutId).toBe('w2');
    expect(snapshot.totalWorkouts).toBe(2);
    expect(snapshot.trend).toBe('rising');
  });

  it('flags fatigue when recent average RIR is <= 0.8', () => {
    const oliwia = buildOliwkaProfileData();
    const w1 = makeWorkout('o1', 6, 'sumo-deadlift', 'Martwy ciąg sumo', 25, 8, 0.5);
    const w2 = makeWorkout('o2', 2, 'sumo-deadlift', 'Martwy ciąg sumo', 25, 8, 0.5);
    const report = analyzeProfileProgress([w2, w1], oliwia.routines, oliwia.nextPlan, 'Oliwia');

    expect(report.trend).toBe('fatigue');
    expect(report.avgRir).toBe(0.5);
  });

  it('provides concise Polish technique tip and tempo breakdown', () => {
    const info = getExerciseTechniqueTip('leg-press', '3-1-1-0');
    expect(info.tip.length).toBeGreaterThan(15);
    expect(info.tempoGuide).toContain('3 s dół');
  });
});
