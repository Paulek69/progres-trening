import { describe, expect, it } from 'vitest';
import { EXERCISE_CATALOG } from '../../data/exercises';
import { parsePolishVoiceInput } from '../voiceParser';

describe('parsePolishVoiceInput', () => {
  it('parses full numeric metric phrase with tempo', () => {
    const parsed = parsePolishVoiceInput(
      '80 kilo 8 powtórzeń zapas 2 tempo 3 1 1',
      EXERCISE_CATALOG
    );
    expect(parsed.weightKg).toBe(80);
    expect(parsed.reps).toBe(8);
    expect(parsed.rir).toBe(2);
    expect(parsed.tempo).toBe('3-1-1-0');
    expect(parsed.setsCount).toBe(1);
    expect(parsed.confidence).toBe('high');
  });

  it('parses exercise name + "na" pattern + spoken RIR', () => {
    const parsed = parsePolishVoiceInput(
      'wyciskanie sztangi 75 na 10 zapas jeden',
      EXERCISE_CATALOG
    );
    expect(parsed.exerciseId).toBe('bench-press-barbell');
    expect(parsed.weightKg).toBe(75);
    expect(parsed.reps).toBe(10);
    expect(parsed.rir).toBe(1);
    expect(parsed.setsCount).toBe(1);
    expect(parsed.confidence).toBe('high');
  });

  it('parses setsCount, reps, weight in kg, and rir', () => {
    const parsed = parsePolishVoiceInput(
      '3 serie po 10 powtórzeń 50 kg rir 2',
      EXERCISE_CATALOG
    );
    expect(parsed.setsCount).toBe(3);
    expect(parsed.reps).toBe(10);
    expect(parsed.weightKg).toBe(50);
    expect(parsed.rir).toBe(2);
    expect(parsed.confidence).toBe('high');
  });

  it('parses partial reps + zero RIR phrase with medium confidence', () => {
    const parsed = parsePolishVoiceInput('8 razy zapas 0', EXERCISE_CATALOG);
    expect(parsed.reps).toBe(8);
    expect(parsed.rir).toBe(0);
    expect(parsed.weightKg).toBeUndefined();
    expect(parsed.setsCount).toBe(1);
    expect(parsed.confidence).toBe('medium');
  });

  it('parses fully spoken Polish numbers including 4-digit tempo sequence', () => {
    const parsed = parsePolishVoiceInput(
      'dziesięć razy sześćdziesiąt pięć kilo zapas dwa tempo trzy jeden jeden zero',
      EXERCISE_CATALOG
    );
    expect(parsed.reps).toBe(10);
    expect(parsed.weightKg).toBe(65);
    expect(parsed.rir).toBe(2);
    expect(parsed.tempo).toBe('3-1-1-0');
    expect(parsed.confidence).toBe('high');
  });

  it('handles half, comma, dot, and 100-250 Polish spoken numbers', () => {
    const half = parsePolishVoiceInput(
      'dwadzieścia dwa i pół kilo 10 powtórzeń',
      EXERCISE_CATALOG
    );
    expect(half.weightKg).toBe(22.5);
    expect(half.reps).toBe(10);

    const comma = parsePolishVoiceInput(
      'osiemdziesiąt dwa przecinek pięć kg 6 razy',
      EXERCISE_CATALOG
    );
    expect(comma.weightKg).toBe(82.5);
    expect(comma.reps).toBe(6);

    const dot = parsePolishVoiceInput(
      'sto dwadzieścia pięć kropka pięć kilo 5 powtórzeń',
      EXERCISE_CATALOG
    );
    expect(dot.weightKg).toBe(125.5);
    expect(dot.reps).toBe(5);

    const poltora = parsePolishVoiceInput(
      'wznosy bokiem półtora kilo 15 razy',
      EXERCISE_CATALOG
    );
    expect(poltora.exerciseId).toBe('lateral-raise-dumbbell');
    expect(poltora.weightKg).toBe(1.5);
    expect(poltora.reps).toBe(15);

    const big = parsePolishVoiceInput(
      'hip thrust dwieście pięćdziesiąt kg 8 powtórzeń zapas 1',
      EXERCISE_CATALOG
    );
    expect(big.exerciseId).toBe('hip-thrust-barbell');
    expect(big.weightKg).toBe(250);
    expect(big.reps).toBe(8);
    expect(big.rir).toBe(1);
  });

  it('fuzzy matches Polish exercises without diacritics and handles typos', () => {
    expect(
      parsePolishVoiceInput(
        'przysiady bulgarskie 24 kg 10 razy zapas 2',
        EXERCISE_CATALOG
      ).exerciseId
    ).toBe('bulgarian-split-squat');

    expect(
      parsePolishVoiceInput('rdl 90 kilo 8 powtorzen', EXERCISE_CATALOG)
        .exerciseId
    ).toBe('rdl-barbell');

    expect(
      parsePolishVoiceInput(
        'sciaganie drazka 60 kg 12 powtorzen',
        EXERCISE_CATALOG
      ).exerciseId
    ).toBe('lat-pulldown');

    expect(
      parsePolishVoiceInput(
        'martwy ciag 140 kg x 5 do upadku',
        EXERCISE_CATALOG
      )
    ).toMatchObject({
      exerciseId: 'deadlift-conventional',
      weightKg: 140,
      reps: 5,
      rir: 0,
    });

    expect(
      parsePolishVoiceInput('ohp 50 kg 6 powtórzeń', EXERCISE_CATALOG)
        .exerciseId
    ).toBe('ohp-barbell');
  });

  it('handles "8 powtórzeń w zapasie 2", bodyweight, and tempo X variants', () => {
    const inReserve = parsePolishVoiceInput(
      '60 kg 8 powtórzeń w zapasie 2',
      EXERCISE_CATALOG
    );
    expect(inReserve.weightKg).toBe(60);
    expect(inReserve.reps).toBe(8);
    expect(inReserve.rir).toBe(2);

    const bw = parsePolishVoiceInput(
      'podciąganie ciężar ciała 10 powtórzeń zapas 1 tempo 2 0 iks 0',
      EXERCISE_CATALOG
    );
    expect(bw.exerciseId).toBe('pull-up-overhand');
    expect(bw.weightKg).toBe(0);
    expect(bw.reps).toBe(10);
    expect(bw.rir).toBe(1);
    expect(bw.tempo).toBe('2-0-x-0');

    const explosive = parsePolishVoiceInput(
      'hip thrust 100 kg 8 razy tempo X',
      EXERCISE_CATALOG
    );
    expect(explosive.tempo).toBe('X');
  });

  it('clamps setsCount to 10 and handles empty or gibberish transcripts safely', () => {
    expect(
      parsePolishVoiceInput('15 serie 10 powtórzeń 40 kg', EXERCISE_CATALOG)
        .setsCount
    ).toBe(10);

    expect(parsePolishVoiceInput('', EXERCISE_CATALOG)).toEqual({
      setsCount: 1,
      confidence: 'low',
      rawTranscript: '',
    });

    const noise = parsePolishVoiceInput('blah blah test', EXERCISE_CATALOG);
    expect(noise.confidence).toBe('low');
    expect(noise.exerciseId).toBeUndefined();
    expect(noise.weightKg).toBeUndefined();
    expect(noise.reps).toBeUndefined();
  });
});
