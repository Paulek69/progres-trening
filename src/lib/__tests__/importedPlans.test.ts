import { describe, expect, it } from 'vitest';
import { EXERCISE_CATALOG, STARTER_SPLITS } from '../../data/exercises';
import {
  buildOliwiaProfileData,
  buildPawelProfileData,
} from '../../data/importedPlans';

describe('imported fresh-start plans (Paweł & Oliwia)', () => {
  const catalogIds = new Set(EXERCISE_CATALOG.map((ex) => ex.id));

  it('references only valid exercise IDs for Paweł and Oliwia routines', () => {
    const pawel = buildPawelProfileData();
    const oliwia = buildOliwiaProfileData();

    for (const profileData of [pawel, oliwia]) {
      for (const routine of profileData.routines) {
        for (const exercise of routine.exercises) {
          expect(catalogIds.has(exercise.exerciseId)).toBe(true);
        }
      }
    }
  });

  it('seeds Paweł cleanly at 0 workouts starting on Trening 1 with Week 1 weights', () => {
    const pawel = buildPawelProfileData();

    expect(pawel.profile.id).toBe('pawel');
    expect(pawel.profile.name).toBe('Paweł');
    expect(pawel.routines).toHaveLength(3);
    expect(pawel.workouts).toHaveLength(0);
    expect(pawel.progressSnapshots).toEqual([]);
    expect(pawel.nextPlan).not.toBeNull();
    expect(pawel.nextPlan?.routineId).toBe('pawel-t1');

    const legPress = pawel.nextPlan?.exercises.find(
      (ex) => ex.exerciseId === 'leg-press',
    );
    expect(legPress?.targetWeightKg).toBe(80);
    expect(legPress?.deltaLabel).toBe('Start');
  });

  it('seeds Oliwia cleanly at 0 workouts starting on Trening 1 with Week 1 weights', () => {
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
