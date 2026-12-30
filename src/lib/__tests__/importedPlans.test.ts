import { describe, expect, it } from 'vitest';
import { EXERCISE_CATALOG, STARTER_SPLITS } from '../../data/exercises';
import {
  buildOliwkaProfileData,
  buildPawelProfileData,
} from '../../data/importedPlans';

describe('imported Google Sheets plans', () => {
  const catalogIds = new Set(EXERCISE_CATALOG.map((ex) => ex.id));

  it('references only valid exercise IDs for Paweł and Oliwka profiles', () => {
    const pawel = buildPawelProfileData();
    const oliwka = buildOliwkaProfileData();

    for (const profileData of [pawel, oliwka]) {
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

  it('seeds Paweł with 3 routines, 9 logged workouts, and an auto-generated nextPlan', () => {
    const pawel = buildPawelProfileData();

    expect(pawel.profile.id).toBe('pawel');
    expect(pawel.profile.name).toBe('Paweł');
    expect(pawel.routines).toHaveLength(3);
    expect(pawel.workouts).toHaveLength(9);
    expect(pawel.nextPlan).not.toBeNull();
    expect(pawel.nextPlan?.routineId).toBe('pawel-t2');
    expect(pawel.nextPlan?.exercises.length).toBe(7);

    const rowTarget = pawel.nextPlan?.exercises.find(
      (ex) => ex.exerciseId === 'chest-supported-row',
    );
    expect(rowTarget?.targetWeightKg).toBeGreaterThan(0);

    const curlTarget = pawel.nextPlan?.exercises.find(
      (ex) => ex.exerciseId === 'cable-curl',
    );
    expect(curlTarget?.targetWeightKg).toBeGreaterThan(0);
  });

  it('seeds Oliwka with 2 routines, 5 logged workouts, and an auto-generated nextPlan', () => {
    const oliwka = buildOliwkaProfileData();

    expect(oliwka.profile.id).toBe('oliwka');
    expect(oliwka.profile.name).toBe('Oliwka');
    expect(oliwka.routines).toHaveLength(2);
    expect(oliwka.workouts).toHaveLength(5);
    expect(oliwka.nextPlan).not.toBeNull();
    expect(oliwka.nextPlan?.routineId).toBe('oliwka-t2');
    expect(oliwka.nextPlan?.exercises.length).toBe(6);

    const sumoTarget = oliwka.nextPlan?.exercises.find(
      (ex) => ex.exerciseId === 'sumo-deadlift',
    );
    expect(sumoTarget?.targetWeightKg).toBeGreaterThan(0);

    const hipThrustTarget = oliwka.nextPlan?.exercises.find(
      (ex) => ex.exerciseId === 'hip-thrust-barbell',
    );
    expect(hipThrustTarget?.targetWeightKg).toBeGreaterThan(0);
  });

  it('includes pawel-v3 and oliwka-plan starter splits with valid exercise IDs', () => {
    const pawelSplit = STARTER_SPLITS.find((s) => s.id === 'pawel-v3');
    const oliwkaSplit = STARTER_SPLITS.find((s) => s.id === 'oliwka-plan');

    expect(pawelSplit).toBeDefined();
    expect(oliwkaSplit).toBeDefined();

    for (const split of [pawelSplit!, oliwkaSplit!]) {
      for (const routine of split.routines) {
        for (const exercise of routine.exercises) {
          expect(catalogIds.has(exercise.exerciseId)).toBe(true);
        }
      }
    }
  });
});
