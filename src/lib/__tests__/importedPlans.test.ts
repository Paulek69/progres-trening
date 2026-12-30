import { describe, expect, it } from 'vitest';
import { EXERCISE_CATALOG, STARTER_SPLITS } from '../../data/exercises';
import {
  PAWEL_TODAY_WORKOUT_ID,
  buildOliwiaProfileData,
  buildPawelProfileData,
} from '../../data/importedPlans';

describe('imported plans (Paweł with 2026-12-30 Trening 2 & fresh Oliwia)', () => {
  const catalogIds = new Set(EXERCISE_CATALOG.map((ex) => ex.id));

  it('references only valid exercise IDs for Paweł and Oliwia routines and workouts', () => {
    const pawel = buildPawelProfileData();
    const oliwia = buildOliwiaProfileData();

    for (const profileData of [pawel, oliwia]) {
      for (const routine of profileData.routines) {
        for (const exercise of routine.exercises) {
          expect(catalogIds.has(exercise.exerciseId)).toBe(true);
        }
      }
      for (const workout of profileData.workouts) {
        for (const exercise of workout.exercises) {
          expect(catalogIds.has(exercise.exerciseId)).toBe(true);
        }
      }
    }
  });

  it('seeds Paweł with today Trening 2 workout, AI snapshot, and nextPlan advanced to Trening 3', () => {
    const pawel = buildPawelProfileData();

    expect(pawel.profile.id).toBe('pawel');
    expect(pawel.profile.name).toBe('Paweł');
    expect(pawel.profile.lastCompletedRoutineId).toBe('pawel-t2');
    expect(pawel.routines).toHaveLength(3);
    expect(pawel.workouts).toHaveLength(1);
    expect(pawel.progressSnapshots).toHaveLength(1);

    const today = pawel.workouts[0];
    expect(today.id).toBe(PAWEL_TODAY_WORKOUT_ID);
    expect(today.routineId).toBe('pawel-t2');
    expect(today.totalVolumeKg).toBe(720);
    expect(today.totalSets).toBe(12);
    expect(today.totalReps).toBe(120);

    const row = today.exercises.find((e) => e.exerciseId === 'chest-supported-row');
    expect(row?.name).toBe('Wiosłowanie hantlami na ławce skośnej');
    expect(row?.sets).toHaveLength(3);
    expect(row?.sets[0].weightKg).toBe(12);
    expect(row?.sets[0].reps).toBe(10);
    expect(row?.sets[0].rir).toBe(2);
    expect(row?.nextPrescription?.targetWeightKg).toBe(12);
    expect(row?.nextPrescription?.targetReps).toBe(11);
    expect(row?.nextPrescription?.deltaLabel).toBe('+1 powt.');

    const press = today.exercises.find((e) => e.exerciseId === 'incline-bench-dumbbell');
    expect(press?.sets).toHaveLength(3);
    expect(press?.sets[0].weightKg).toBe(12);
    expect(press?.sets[0].reps).toBe(10);
    expect(press?.sets[0].rir).toBe(2);
    expect(press?.nextPrescription?.targetWeightKg).toBe(12);
    expect(press?.nextPrescription?.targetReps).toBe(11);
    expect(press?.nextPrescription?.deltaLabel).toBe('+1 powt.');

    const biceps = today.exercises.find((e) => e.exerciseId === 'cable-curl');
    expect(biceps?.sets[0].weightKg).toBe(0);
    expect(biceps?.sets[0].rir).toBe(2);

    const triceps = today.exercises.find((e) => e.exerciseId === 'tricep-pushdown-cable');
    expect(triceps?.sets[0].weightKg).toBe(0);
    expect(triceps?.sets[0].rir).toBe(2);

    expect(pawel.nextPlan).not.toBeNull();
    expect(pawel.nextPlan?.routineId).toBe('pawel-t3');
  });

  it('keeps Oliwia cleanly at 0 workouts starting on Trening 1 with Week 1 weights', () => {
    const oliwia = buildOliwiaProfileData();

    expect(oliwia.profile.id).toBe('oliwia');
    expect(oliwia.profile.name).toBe('Oliwia');
    expect(oliwia.routines).toHaveLength(2);
    expect(oliwia.workouts).toHaveLength(0);
    expect(oliwia.progressSnapshots).toEqual([]);
    expect(oliwia.nextPlan).not.toBeNull();
    expect(oliwia.nextPlan?.routineId).toBe('oliwia-t1');

    const rdl = oliwia.nextPlan?.exercises.find(
      (ex) => ex.exerciseId === 'rdl-barbell',
    );
    expect(rdl?.targetWeightKg).toBe(15);
    expect(rdl?.deltaLabel).toBe('Start');
  });

  it('keeps pawel-v3 and oliwka-plan starter splits valid', () => {
    const pawelSplit = STARTER_SPLITS.find((s) => s.id === 'pawel-v3');
    const oliwiaSplit = STARTER_SPLITS.find((s) => s.id === 'oliwka-plan');

    expect(pawelSplit).toBeDefined();
    expect(oliwiaSplit).toBeDefined();

    for (const split of [pawelSplit!, oliwiaSplit!]) {
      for (const routine of split.routines) {
        for (const exercise of routine.exercises) {
          expect(catalogIds.has(exercise.exerciseId)).toBe(true);
        }
      }
    }
  });
});
