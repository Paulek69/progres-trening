import { normalizePolishText } from '../data/exercises';
import type { ExerciseDefinition, ParsedVoiceSet } from '../types/workout';

const UNITS: Record<string, number> = {
  zero: 0,
  jeden: 1,
  jedna: 1,
  jedno: 1,
  jednego: 1,
  dwa: 2,
  dwie: 2,
  dwoch: 2,
  trzy: 3,
  trzech: 3,
  cztery: 4,
  czterech: 4,
  piec: 5,
  pieciu: 5,
  szesc: 6,
  szesciu: 6,
  siedem: 7,
  siedmiu: 7,
  osiem: 8,
  osmiu: 8,
  dziewiec: 9,
  dziewieciu: 9,
};

const TEENS: Record<string, number> = {
  dziesiec: 10,
  jedenascie: 11,
  dwanascie: 12,
  trzynascie: 13,
  czternascie: 14,
  pietnascie: 15,
  szesnascie: 16,
  siedemnascie: 17,
  osiemnascie: 18,
  dziewietnascie: 19,
};

const TENS: Record<string, number> = {
  dwadziescia: 20,
  trzydziesci: 30,
  czterdziesci: 40,
  piecdziesiat: 50,
  szescdziesiat: 60,
  siedemdziesiat: 70,
  osiemdziesiat: 80,
  dziewiecdziesiat: 90,
};

const HUNDREDS: Record<string, number> = {
  sto: 100,
  dwiescie: 200,
};

const FILLER_TOKENS = new Set([
  'zrobilem',
  'zrobilam',
  'wykonalem',
  'wykonalam',
  'cwiczenie',
  'dzis',
  'dzisiaj',
  'seria',
  'serie',
  'serii',
  'set',
  'sety',
  'setow',
  'po',
  'na',
  'z',
  'ze',
  'w',
  'we',
  'do',
  'i',
  'oraz',
  'o',
  'od',
  'kg',
  'kilo',
  'kilogram',
  'kilograma',
  'kilogramy',
  'kilogramow',
  'powtorzen',
  'powtorzenia',
  'powtorzenie',
  'powt',
  'razy',
  'raz',
  'zapas',
  'zapasu',
  'zapasem',
  'zapasie',
  'rir',
  'tempo',
  'ciezar',
  'ciezarem',
  'obciazenie',
  'obciazeniem',
  'ciala',
  'bez',
  'upadku',
  'to',
  'wynosi',
  'x',
]);

function formatDecimalToken(num: number): string {
  const clean = Math.round(num * 100) / 100;
  return String(clean);
}

function getNumberKind(
  word: string
): { kind: 'hundred' | 'ten' | 'teen' | 'unit'; value: number } | null {
  if (word in HUNDREDS) return { kind: 'hundred', value: HUNDREDS[word] };
  if (word in TENS) return { kind: 'ten', value: TENS[word] };
  if (word in TEENS) return { kind: 'teen', value: TEENS[word] };
  if (word in UNITS) return { kind: 'unit', value: UNITS[word] };
  return null;
}

/**
 * Converts Polish spoken numbers (0..250+), "pół", "i pół", "półtora",
 * and "przecinek"/"kropka" decimals into numeric tokens while preserving
 * separate digit sequences like "trzy jeden jeden zero" -> "3 1 1 0".
 */
function convertPolishNumbersToDigits(normalized: string): string {
  let text = normalized
    // Convert decimal commas inside digits: "82,5" -> "82.5"
    .replace(/(\d+)\s*,\s*(\d+)/g, '$1.$2')
    // Separate punctuation so word tokenization stays clean (keep dots inside floats)
    .replace(/[^\p{L}\p{N}.\-/\s×*]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text) return '';

  const rawTokens = text.split(' ');
  const tokens: string[] = [];

  let i = 0;
  while (i < rawTokens.length) {
    const token = rawTokens[i];

    // Map "półtora" / "półtorej"
    if (token === 'poltora' || token === 'poltorej') {
      tokens.push('1.5');
      i += 1;
      continue;
    }

    // Map standalone "pół" (if not preceded by a number handled below)
    if (token === 'pol') {
      tokens.push('0.5');
      i += 1;
      continue;
    }

    // Handle Polish number words in descending place-value groups
    const firstNum = getNumberKind(token);
    if (firstNum) {
      let total = firstNum.value;
      let state = firstNum.kind;
      i += 1;

      if (state === 'hundred' && i < rawTokens.length) {
        const next = getNumberKind(rawTokens[i]);
        if (next && (next.kind === 'ten' || next.kind === 'teen' || next.kind === 'unit')) {
          if (!(next.kind === 'unit' && next.value === 0)) {
            total += next.value;
            state = next.kind;
            i += 1;
          }
        }
      }

      if (state === 'ten' && i < rawTokens.length) {
        const next = getNumberKind(rawTokens[i]);
        if (next && next.kind === 'unit' && next.value > 0) {
          total += next.value;
          i += 1;
        }
      }

      tokens.push(formatDecimalToken(total));
      continue;
    }

    // Keep word "iks" only if preceded by tempo tokens or "tempo"
    if (token === 'iks' && tokens.length > 0) {
      const prev = tokens[tokens.length - 1];
      if (prev === 'tempo' || /^[0-9x]$/.test(prev)) {
        tokens.push('x');
        i += 1;
        continue;
      }
    }

    tokens.push(token);
    i += 1;
  }

  text = tokens.join(' ');

  // Handle "<num> i pół" / "<num> pół"
  text = text.replace(/\b(\d+)\s+(?:i\s+)?pol\b/g, (_, intPart: string) =>
    formatDecimalToken(Number(intPart) + 0.5)
  );
  // Handle case where standalone "pol" was already turned into "0.5": "82 i 0.5"
  text = text.replace(/\b(\d+)\s+(?:i\s+)?0\.5\b/g, (_, intPart: string) =>
    formatDecimalToken(Number(intPart) + 0.5)
  );

  // Handle "<num> przecinek <num>" and "<num> kropka <num>"
  text = text.replace(
    /\b(\d+)\s+(?:przecinek|kropka)\s+(\d+)\b/g,
    '$1.$2'
  );

  return text.replace(/\s+/g, ' ').trim();
}

function normalizeTempoMatch(parts: string[]): string {
  const cleaned = parts.map((p) => p.toLowerCase());
  if (cleaned.length === 1 && cleaned[0] === 'x') return 'X';
  if (cleaned.length === 3) {
    return `${cleaned[0]}-${cleaned[1]}-${cleaned[2]}-0`;
  }
  return cleaned.slice(0, 4).join('-');
}

function removeSpan(text: string, start: number, length: number): string {
  return `${text.slice(0, start)} ${text.slice(start + length)}`;
}

function cleanExerciseQuery(text: string): string {
  const tokens = text
    .replace(/[-/×*.]/g, ' ')
    .replace(/\b\d+\b/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !FILLER_TOKENS.has(t));

  return tokens.join(' ');
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  const curr = new Array<number>(n + 1);

  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j += 1) prev[j] = curr[j];
  }

  return prev[n];
}

function tokenSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const minLen = Math.min(a.length, b.length);
  const maxLen = Math.max(a.length, b.length);

  // Shared Polish stem prefix (e.g. "przysiady" vs "przysiad", "wioslowania" vs "wioslowanie")
  if (minLen >= 4) {
    let prefix = 0;
    while (prefix < minLen && a[prefix] === b[prefix]) prefix += 1;
    if (prefix >= 5 || (prefix >= 4 && prefix / maxLen >= 0.65)) {
      return Math.min(0.95, 0.7 + (prefix / maxLen) * 0.25);
    }
  }

  const dist = levenshtein(a, b);
  if (maxLen >= 5 && dist <= 2) {
    return 1 - dist / maxLen;
  }
  if (maxLen >= 3 && dist <= 1) {
    return 1 - dist / maxLen;
  }
  return 0;
}

function stripPunctuation(text: string): string {
  return normalizePolishText(text)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function scoreCandidate(query: string, candidate: string): number {
  if (!query || !candidate) return 0;
  if (query === candidate) return 1;

  if (` ${query} `.includes(` ${candidate} `)) {
    const ratio = candidate.length / query.length;
    return Math.min(0.98, 0.8 + ratio * 0.18);
  }

  if (` ${candidate} `.includes(` ${query} `)) {
    const ratio = query.length / candidate.length;
    return Math.min(0.92, 0.58 + ratio * 0.34);
  }

  const qTokens = query.split(' ').filter((t) => t.length >= 2);
  const cTokens = candidate.split(' ').filter((t) => t.length >= 2);
  if (qTokens.length === 0 || cTokens.length === 0) return 0;

  let qScoreSum = 0;
  for (const qt of qTokens) {
    let best = 0;
    for (const ct of cTokens) {
      const sim = tokenSimilarity(qt, ct);
      if (sim > best) best = sim;
    }
    qScoreSum += best;
  }
  const qCoverage = qScoreSum / qTokens.length;

  let cScoreSum = 0;
  for (const ct of cTokens) {
    let best = 0;
    for (const qt of qTokens) {
      const sim = tokenSimilarity(ct, qt);
      if (sim > best) best = sim;
    }
    cScoreSum += best;
  }
  const cCoverage = cScoreSum / cTokens.length;

  return qCoverage * 0.65 + cCoverage * 0.35;
}

interface ExerciseMatch {
  exercise: ExerciseDefinition;
  score: number;
}

function matchExercise(
  query: string,
  catalog: ExerciseDefinition[]
): ExerciseMatch | null {
  if (query.length < 2 || catalog.length === 0) return null;

  let best: {
    exercise: ExerciseDefinition;
    score: number;
    candidateLength: number;
  } | null = null;

  for (const exercise of catalog) {
    const candidates = [exercise.name, ...exercise.aliases];
    for (const rawCandidate of candidates) {
      const candidate = stripPunctuation(rawCandidate);
      if (!candidate) continue;
      const score = scoreCandidate(query, candidate);
      if (
        !best ||
        score > best.score + 1e-6 ||
        (Math.abs(score - best.score) <= 1e-6 &&
          candidate.length < best.candidateLength)
      ) {
        best = { exercise, score, candidateLength: candidate.length };
      }
    }
  }

  if (!best || best.score < 0.52) return null;
  return { exercise: best.exercise, score: best.score };
}

/** Parses Polish natural-language workout speech into structured set fields. */
export function parsePolishVoiceInput(
  transcript: string,
  catalog: ExerciseDefinition[]
): ParsedVoiceSet {
  const rawTranscript = transcript.trim();
  if (!rawTranscript) {
    return {
      setsCount: 1,
      confidence: 'low',
      rawTranscript,
    };
  }

  const normalized = normalizePolishText(rawTranscript);
  let working = convertPolishNumbersToDigits(normalized);

  let tempo: string | undefined;
  let rir: number | undefined;
  let setsCount = 1;
  let weightKg: number | undefined;
  let reps: number | undefined;

  // 1. Tempo extraction (run first so digits do not leak into weight/reps).
  const tempoDelimitedMatch = working.match(
    /\btempo\s+([0-9x](?:[\s\-/]+[0-9x]){2,3})\b/i
  );
  if (tempoDelimitedMatch && tempoDelimitedMatch.index !== undefined) {
    const parts = tempoDelimitedMatch[1].split(/[\s\-/]+/).filter(Boolean);
    tempo = normalizeTempoMatch(parts);
    working = removeSpan(
      working,
      tempoDelimitedMatch.index,
      tempoDelimitedMatch[0].length
    );
  } else {
    const tempoCompactMatch = working.match(/\btempo\s+([0-9x]{3,4}|x)\b/i);
    if (tempoCompactMatch && tempoCompactMatch.index !== undefined) {
      tempo = normalizeTempoMatch(tempoCompactMatch[1].split(''));
      working = removeSpan(
        working,
        tempoCompactMatch.index,
        tempoCompactMatch[0].length
      );
    }
  }

  // 2. RIR / zapas extraction.
  const rirAfterMatch = working.match(
    /\b(?:zapas(?:u|em)?|rir|w\s+zapasie)\s*(?:to|na|wynosi|=|:)?\s*(\d+(?:\.\d+)?)\b/i
  );
  if (rirAfterMatch && rirAfterMatch.index !== undefined) {
    const parsedRir = Number(rirAfterMatch[1]);
    if (Number.isFinite(parsedRir) && parsedRir >= 0 && parsedRir <= 10) {
      rir = parsedRir;
    }
    working = removeSpan(working, rirAfterMatch.index, rirAfterMatch[0].length);
  } else {
    const rirBeforeMatch = working.match(
      /\b(\d+(?:\.\d+)?)\s*(?:powtorzen\s+w\s+zapasie|w\s+zapasie|rir)\b/i
    );
    if (rirBeforeMatch && rirBeforeMatch.index !== undefined) {
      const parsedRir = Number(rirBeforeMatch[1]);
      if (Number.isFinite(parsedRir) && parsedRir >= 0 && parsedRir <= 10) {
        rir = parsedRir;
      }
      working = removeSpan(
        working,
        rirBeforeMatch.index,
        rirBeforeMatch[0].length
      );
    } else if (/\b(?:bez\s+zapasu|do\s+upadku)\b/i.test(working)) {
      rir = 0;
      working = working.replace(/\b(?:bez\s+zapasu|do\s+upadku)\b/gi, ' ');
    }
  }

  // 3. Sets count extraction (default 1, clamped 1..10).
  const setsMatch = working.match(
    /\b(\d+)\s*(?:serie|serii|seria|sety|setow|set)\b/i
  );
  if (setsMatch && setsMatch.index !== undefined) {
    const parsedSets = Math.round(Number(setsMatch[1]));
    if (Number.isFinite(parsedSets) && parsedSets >= 1) {
      setsCount = Math.min(10, parsedSets);
    }
    working = removeSpan(working, setsMatch.index, setsMatch[0].length);
  }

  // 4. Explicit weight extraction (unit-tagged or bodyweight).
  const weightUnitMatch = working.match(
    /\b(\d+(?:\.\d+)?)\s*(?:kg|kilo|kilogramow|kilogramy|kilograma|kilogram)\b/i
  );
  if (weightUnitMatch && weightUnitMatch.index !== undefined) {
    const parsedWeight = Number(weightUnitMatch[1]);
    if (Number.isFinite(parsedWeight) && parsedWeight >= 0) {
      weightKg = Math.round(parsedWeight * 100) / 100;
    }
    working = removeSpan(
      working,
      weightUnitMatch.index,
      weightUnitMatch[0].length
    );
  } else if (/\bciezar(?:em)?\s+ciala\b/i.test(working)) {
    weightKg = 0;
    working = working.replace(/\bciezar(?:em)?\s+ciala\b/gi, ' ');
  }

  // 5. Explicit reps extraction.
  const repsMatch = working.match(
    /\b(\d+)\s*(?:powtorzen|powtorzenia|powtorzenie|powt|razy|raz)\b/i
  );
  if (repsMatch && repsMatch.index !== undefined) {
    const parsedReps = Math.round(Number(repsMatch[1]));
    if (Number.isFinite(parsedReps) && parsedReps > 0) {
      reps = parsedReps;
    }
    working = removeSpan(working, repsMatch.index, repsMatch[0].length);
  }

  // 6. Paired "weight na reps" or "weight x reps" pattern (e.g. "75 na 10").
  if (weightKg === undefined || reps === undefined) {
    const pairMatch = working.match(
      /\b(\d+(?:\.\d+)?)\s*(?:na|x|×|\*)\s*(\d+)\b/i
    );
    if (pairMatch && pairMatch.index !== undefined) {
      const first = Number(pairMatch[1]);
      const second = Math.round(Number(pairMatch[2]));
      if (weightKg === undefined && Number.isFinite(first) && first >= 0) {
        weightKg = Math.round(first * 100) / 100;
      }
      if (reps === undefined && Number.isFinite(second) && second > 0) {
        reps = second;
      }
      working = removeSpan(working, pairMatch.index, pairMatch[0].length);
    }
  }

  // 7. Fallbacks for "po <reps>" or single leftover number when weight is already parsed.
  if (reps === undefined) {
    const poRepsMatch = working.match(/\bpo\s+(\d+)\b/i);
    if (poRepsMatch && poRepsMatch.index !== undefined) {
      const parsedReps = Math.round(Number(poRepsMatch[1]));
      if (Number.isFinite(parsedReps) && parsedReps > 0 && parsedReps <= 100) {
        reps = parsedReps;
      }
      working = removeSpan(working, poRepsMatch.index, poRepsMatch[0].length);
    }
  }

  if (weightKg === undefined) {
    const explicitWeightLabel = working.match(
      /\b(?:ciezar(?:em)?|waga)\s+(\d+(?:\.\d+)?)\b/i
    );
    if (explicitWeightLabel && explicitWeightLabel.index !== undefined) {
      const parsedWeight = Number(explicitWeightLabel[1]);
      if (Number.isFinite(parsedWeight) && parsedWeight >= 0) {
        weightKg = Math.round(parsedWeight * 100) / 100;
      }
      working = removeSpan(
        working,
        explicitWeightLabel.index,
        explicitWeightLabel[0].length
      );
    }
  }

  if (weightKg !== undefined && reps === undefined) {
    const leftoverNum = working.match(/\b(\d+)\b/);
    if (leftoverNum && leftoverNum.index !== undefined) {
      const parsedReps = Math.round(Number(leftoverNum[1]));
      if (parsedReps > 0 && parsedReps <= 100) {
        reps = parsedReps;
        working = removeSpan(
          working,
          leftoverNum.index,
          leftoverNum[0].length
        );
      }
    }
  }

  // 8. Exercise fuzzy matching on remaining non-metric text.
  const exerciseQuery = cleanExerciseQuery(working);
  const exerciseMatch = matchExercise(exerciseQuery, catalog);

  // 9. Confidence scoring.
  let confidence: ParsedVoiceSet['confidence'] = 'low';
  const hasWeightAndReps = weightKg !== undefined && reps !== undefined;
  const hasExercise = exerciseMatch !== null;
  const hasGoodExercise = exerciseMatch !== null && exerciseMatch.score >= 0.78;
  const hasQueryText = exerciseQuery.length >= 2;

  if (hasWeightAndReps && (!hasQueryText || hasGoodExercise)) {
    confidence = 'high';
  } else if (
    hasWeightAndReps ||
    (hasExercise && (weightKg !== undefined || reps !== undefined)) ||
    (reps !== undefined && rir !== undefined) ||
    (weightKg !== undefined && (rir !== undefined || tempo !== undefined))
  ) {
    confidence = 'medium';
  }

  const result: ParsedVoiceSet = {
    setsCount,
    confidence,
    rawTranscript,
  };

  if (exerciseMatch) {
    result.exerciseId = exerciseMatch.exercise.id;
    result.exerciseName = exerciseMatch.exercise.name;
  }
  if (weightKg !== undefined) result.weightKg = weightKg;
  if (reps !== undefined) result.reps = reps;
  if (rir !== undefined) result.rir = rir;
  if (tempo !== undefined) result.tempo = tempo;

  return result;
}
