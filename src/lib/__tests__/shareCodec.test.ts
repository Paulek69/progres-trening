import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildShareUrl,
  decodeSharedRoutine,
  encodeSharedRoutine,
  extractShareParamFromUrl,
  formatWorkoutShareText,
} from '../shareCodec';
import type { SharedRoutinePayload, Workout } from '../../types/workout';

const samplePayload: SharedRoutinePayload = {
  v: 1,
  author: 'Paweł',
  title: 'Pośladki & Góra — Plan 3-dniowy',
  description: 'Delikatna progresja z kontrolą tempa i zapasem RIR 2.',
  routines: [
    {
      name: 'Dzień A — Pośladki i Plecy',
      splitGroup: 'Pośladki & Góra',
      orderIndex: 0,
      notes: 'Pauza 1 s w górnej fazie hip thrustów.',
      exercises: [
        {
          exerciseId: 'hip-thrust',
          name: 'Hip thrust ze sztangą',
          muscleGroup: 'Pośladki',
          targetSets: 4,
          repRangeMin: 8,
          repRangeMax: 12,
          targetRir: 2,
          tempo: '3-1-1-1',
          weightStepKg: 2.5,
          restSeconds: 120,
        },
        {
          exerciseId: 'lat-pulldown',
          name: 'Ściąganie drążka wyciągu górnego',
          muscleGroup: 'Plecy',
          targetSets: 3,
          repRangeMin: 10,
          repRangeMax: 15,
          targetRir: 2,
          tempo: '3-0-1-1',
          weightStepKg: 2.5,
          restSeconds: 90,
        },
      ],
    },
    {
      name: 'Dzień B — Góra i Dwugłowe',
      splitGroup: 'Pośladki & Góra',
      orderIndex: 1,
      notes: 'Zwróć uwagę na powolną fazę ekscentryczną.',
      exercises: [
        {
          exerciseId: 'rdl',
          name: 'Rumuński martwy ciąg (RDL)',
          muscleGroup: 'Pośladki',
          targetSets: 3,
          repRangeMin: 8,
          repRangeMax: 10,
          targetRir: 2,
          tempo: '3-1-1-0',
          weightStepKg: 2.5,
          restSeconds: 120,
        },
      ],
    },
  ],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('shareCodec', () => {
  it('round-trips a Polish routine payload with diacritics', async () => {
    const code = await encodeSharedRoutine(samplePayload);
    expect(code.startsWith('z1.') || code.startsWith('u1.')).toBe(true);
    expect(code).toMatch(/^[zu]1\.[A-Za-z0-9\-_]+$/);

    const decoded = await decodeSharedRoutine(code);
    expect(decoded).toEqual(samplePayload);
  });

  it('uses z1. compression when CompressionStream is available and stays shorter than u1.', async () => {
    const hasStreams =
      typeof CompressionStream !== 'undefined' &&
      typeof DecompressionStream !== 'undefined';
    if (!hasStreams) return;

    const compressedCode = await encodeSharedRoutine(samplePayload);
    expect(compressedCode.startsWith('z1.')).toBe(true);

    const originalCompression = globalThis.CompressionStream;
    vi.stubGlobal('CompressionStream', undefined);
    const uncompressedCode = await encodeSharedRoutine(samplePayload);
    vi.stubGlobal('CompressionStream', originalCompression);

    expect(uncompressedCode.startsWith('u1.')).toBe(true);
    expect(compressedCode.length).toBeLessThan(uncompressedCode.length);

    expect(await decodeSharedRoutine(compressedCode)).toEqual(samplePayload);
    expect(await decodeSharedRoutine(uncompressedCode)).toEqual(samplePayload);
  });

  it('falls back cleanly to u1. when CompressionStream is unavailable', async () => {
    vi.stubGlobal('CompressionStream', undefined);
    const code = await encodeSharedRoutine(samplePayload);
    expect(code.startsWith('u1.')).toBe(true);

    const decoded = await decodeSharedRoutine(code);
    expect(decoded).toEqual(samplePayload);
  });

  it('decodes full URLs containing ?share= on GitHub Pages subpath', async () => {
    vi.stubGlobal('window', {
      location: {
        origin: 'https://example.github.io',
        pathname: '/progres-trening/',
        search: '',
      },
    });

    const url = await buildShareUrl(samplePayload);
    expect(url.startsWith('https://example.github.io/progres-trening/?share=')).toBe(
      true,
    );

    const decoded = await decodeSharedRoutine(url);
    expect(decoded).toEqual(samplePayload);
  });

  it('extracts share parameter from search string, full URL, or hash query', () => {
    expect(extractShareParamFromUrl('?share=u1.abc_123-XYZ')).toBe('u1.abc_123-XYZ');
    expect(
      extractShareParamFromUrl(
        'https://user.github.io/progres-trening/?foo=1&share=z1.testCode#top',
      ),
    ).toBe('z1.testCode');
    expect(
      extractShareParamFromUrl(
        'https://user.github.io/progres-trening/#/import?share=z1.hashCode',
      ),
    ).toBe('z1.hashCode');
    expect(extractShareParamFromUrl('?other=123')).toBeNull();
    expect(extractShareParamFromUrl('')).toBeNull();
  });

  it('throws descriptive Polish errors on invalid inputs and malformed payloads', async () => {
    await expect(decodeSharedRoutine('')).rejects.toThrow(/Wklej link lub kod/);
    await expect(decodeSharedRoutine('invalid_prefix')).rejects.toThrow(
      /Nieprawidłowy format kodu/,
    );
    await expect(decodeSharedRoutine('u1.%%%')).rejects.toThrow(/niedozwolone znaki/);
    await expect(
      decodeSharedRoutine('https://example.com/progres-trening/?foo=bar'),
    ).rejects.toThrow(/nie znaleziono parametru/);

    // Invalid version
    const wrongVersion = btoa(
      JSON.stringify({ v: 2, t: 'Plan', r: [] }),
    )
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    await expect(decodeSharedRoutine(`u1.${wrongVersion}`)).rejects.toThrow(
      /wersja/,
    );

    // Non-array exercises
    const badExercises = btoa(
      JSON.stringify({
        v: 1,
        t: 'Test',
        r: [{ n: 'Dzien A', e: 'not-an-array' }],
      }),
    )
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    await expect(decodeSharedRoutine(`u1.${badExercises}`)).rejects.toThrow(
      /Lista ćwiczeń/,
    );
  });

  it('clamps oversized strings and numeric values safely while rejecting excessive routine counts', async () => {
    const longTitle = 'A'.repeat(200);
    const overNumeric = {
      v: 1,
      a: 'B'.repeat(120),
      t: longTitle,
      d: 'D'.repeat(600),
      r: [
        {
          n: 'Dzień 1',
          g: 'Test',
          o: 0,
          e: [
            {
              i: 'squat',
              n: 'Przysiad',
              m: 'Nogi',
              s: 99,
              mn: 10,
              mx: 5,
              r: 25,
              t: '3-1-1-0',
              st: 100,
              rs: 5000,
            },
          ],
        },
      ],
    };

    const rawBytes = new TextEncoder().encode(JSON.stringify(overNumeric));
    let binary = '';
    for (const byte of rawBytes) {
      binary += String.fromCharCode(byte);
    }
    const encoded = btoa(binary)
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    const decoded = await decodeSharedRoutine(`u1.${encoded}`);

    expect(decoded.title.length).toBe(120);
    expect(decoded.author.length).toBe(60);
    expect(decoded.description.length).toBe(400);
    const ex = decoded.routines[0].exercises[0];
    expect(ex.targetSets).toBe(30);
    expect(ex.repRangeMin).toBe(10);
    expect(ex.repRangeMax).toBe(10);
    expect(ex.targetRir).toBe(10);
    expect(ex.weightStepKg).toBe(50);
    expect(ex.restSeconds).toBe(900);

    const tooManyRoutines: SharedRoutinePayload = {
      v: 1,
      author: 'Ja',
      title: 'Za duży',
      description: '',
      routines: Array.from({ length: 21 }, (_, idx) => ({
        name: `Dzień ${idx + 1}`,
        splitGroup: 'Split',
        orderIndex: idx,
        notes: '',
        exercises: [],
      })),
    };
    await expect(encodeSharedRoutine(tooManyRoutines)).rejects.toThrow(
      /maksymalnie 20/,
    );
  });

  it('formats a clean Hevy-style Polish workout share snippet with PRs', () => {
    const workout: Workout = {
      id: 'w1',
      routineId: 'r1',
      routineName: 'FBW A',
      startedAt: '2026-12-30T17:00:00.000Z',
      finishedAt: '2026-12-30T17:52:00.000Z',
      durationSeconds: 3120,
      totalVolumeKg: 4250.5,
      totalSets: 9,
      totalReps: 78,
      notes: 'Świetna kontrola tempa.',
      exercises: [
        {
          id: 'le1',
          exerciseId: 'bench-press',
          name: 'Wyciskanie sztangi na ławce płaskiej',
          muscleGroup: 'Klatka',
          tempo: '3-1-1-0',
          repRangeMin: 6,
          repRangeMax: 10,
          targetRir: 2,
          weightStepKg: 2.5,
          restSeconds: 150,
          sets: [
            {
              id: 's0',
              setNumber: 1,
              weightKg: 40,
              reps: 10,
              rir: 5,
              tempo: '3-1-1-0',
              setType: 'warmup',
              completed: true,
            },
            {
              id: 's1',
              setNumber: 2,
              weightKg: 82.5,
              reps: 8,
              rir: 2,
              tempo: '3-1-1-0',
              setType: 'normal',
              completed: true,
            },
            {
              id: 's2',
              setNumber: 3,
              weightKg: 82.5,
              reps: 7,
              rir: 1,
              tempo: '3-1-1-0',
              setType: 'normal',
              completed: true,
            },
          ],
        },
        {
          id: 'le2',
          exerciseId: 'pull-up',
          name: 'Podciąganie na drążku',
          muscleGroup: 'Plecy',
          tempo: '2-1-1-0',
          repRangeMin: 6,
          repRangeMax: 12,
          targetRir: 1,
          weightStepKg: 2.5,
          restSeconds: 120,
          sets: [
            {
              id: 'p1',
              setNumber: 1,
              weightKg: 0,
              reps: 10,
              rir: 1,
              tempo: '2-1-1-0',
              setType: 'normal',
              completed: true,
            },
          ],
        },
      ],
      personalRecords: [
        {
          exerciseId: 'bench-press',
          exerciseName: 'Wyciskanie sztangi na ławce płaskiej',
          type: 'e1rm',
          value: 104.5,
          previousValue: 101.2,
        },
      ],
    };

    const text = formatWorkoutShareText(workout);
    expect(text).toContain('💪 FBW A');
    expect(text).toContain('52 min');
    expect(text).toContain('4 250,5 kg');
    expect(text).toContain('9 serii');
    expect(text).toContain('82,5 kg × 8 @ RIR 2');
    expect(text).toContain('Masa ciała × 10 @ RIR 1');
    expect(text).toContain('🏆 Nowe rekordy:');
    expect(text).toContain('104,5 kg');
    expect(text).toContain('Świetna kontrola tempa.');
  });
});
