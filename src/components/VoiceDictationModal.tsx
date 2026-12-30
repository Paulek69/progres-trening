import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, Mic, MicOff, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { parsePolishVoiceInput } from '../lib/voiceParser';
import type { LoggedExercise } from '../types/workout';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function formatNumberPl(value: number): string {
  return String(value).replace('.', ',');
}

const QUICK_EXAMPLES = [
  '80 kg 8 powt zapas 2 tempo 3-1-1',
  'wyciskanie sztangi 75 na 10 zapas 1',
  '3 serie po 10 powtórzeń 50 kg rir 2',
  '8 razy zapas 0',
];

const CONFIDENCE_META = {
  high: { label: 'Pewne odczytanie', badgeClass: 'badge-green' },
  medium: { label: 'Wymaga sprawdzenia', badgeClass: 'badge-amber' },
  low: { label: 'Mało danych', badgeClass: 'badge-neutral' },
} as const;

export interface VoiceDictationModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetExercise?: LoggedExercise | null;
}

export function VoiceDictationModal({
  isOpen,
  onClose,
  targetExercise = null,
}: VoiceDictationModalProps) {
  const { allExercises, activeWorkout, applyVoiceSet } = useApp();
  const [transcript, setTranscript] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [applyError, setApplyError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const baseTextRef = useRef('');

  const isSupported = useMemo(() => getSpeechRecognitionCtor() !== null, []);

  const stopListening = () => {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        // Ignore if recognition already stopped
      }
    }
    setIsListening(false);
  };

  useEffect(() => {
    if (!isOpen) {
      stopListening();
      setSpeechError(null);
      setApplyError(null);
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      stopListening();
    };
  }, [isOpen, onClose]);

  const parsed = useMemo(
    () => parsePolishVoiceInput(transcript, allExercises),
    [transcript, allExercises]
  );

  if (!isOpen) return null;

  const toggleListening = () => {
    setSpeechError(null);
    setApplyError(null);

    if (isListening) {
      stopListening();
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setSpeechError('Ta przeglądarka nie obsługuje rozpoznawania mowy. Wpisz serię ręcznie poniżej.');
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = 'pl-PL';
      rec.continuous = false;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      baseTextRef.current = '';

      rec.onresult = (event) => {
        let finalPart = '';
        let interimPart = '';
        for (let i = 0; i < event.results.length; i += 1) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? '';
          if (result.isFinal) {
            finalPart += `${text} `;
          } else {
            interimPart += text;
          }
        }
        const combined = `${baseTextRef.current}${finalPart}${interimPart}`.trim();
        setTranscript(combined);
      };

      rec.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setSpeechError('Brak zgody na mikrofon. Zezwól na dostęp w przeglądarce lub wpisz tekst.');
        } else if (event.error === 'no-speech') {
          setSpeechError('Nie wykryto mowy. Spróbuj ponownie i mów wyraźniej.');
        } else if (event.error !== 'aborted') {
          setSpeechError('Nie udało się rozpoznać mowy. Możesz wpisać serię ręcznie.');
        }
        stopListening();
      };

      rec.onend = () => {
        recognitionRef.current = null;
        setIsListening(false);
      };

      recognitionRef.current = rec;
      setTranscript('');
      setIsListening(true);
      rec.start();
    } catch {
      setSpeechError('Nie udało się uruchomić mikrofonu. Wpisz serię ręcznie.');
      stopListening();
    }
  };

  const hasParsedData =
    parsed.weightKg !== undefined ||
    parsed.reps !== undefined ||
    parsed.rir !== undefined ||
    parsed.tempo !== undefined ||
    parsed.exerciseId !== undefined;

  const canSave = Boolean(activeWorkout && transcript.trim().length > 0 && hasParsedData);
  const resolvedExerciseName = parsed.exerciseName ?? targetExercise?.name;
  const confidenceInfo = CONFIDENCE_META[parsed.confidence];

  const handleSave = () => {
    setApplyError(null);
    if (!activeWorkout) {
      setApplyError('Najpierw rozpocznij trening, aby zapisać serię.');
      return;
    }
    const result = applyVoiceSet(parsed, targetExercise?.id);
    if (result.applied) {
      stopListening();
      setTranscript('');
      onClose();
    } else {
      setApplyError(result.message);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="voice-modal-title"
      onClick={onClose}
    >
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 id="voice-modal-title" className="modal-title">
              Dyktowanie serii
            </h2>
            {targetExercise && (
              <p className="muted-text">Dla: {targetExercise.name}</p>
            )}
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Zamknij okno dyktowania"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="modal-body">
          {!activeWorkout && (
            <div className="alert-box alert-box-warning" role="status">
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
              <span>Najpierw rozpocznij trening, aby zapisać serię.</span>
            </div>
          )}

          <div className="mic-stage">
            <button
              type="button"
              className={`mic-button${isListening ? ' mic-button-listening' : ''}`}
              onClick={toggleListening}
              disabled={!isSupported}
              aria-label={isListening ? 'Zatrzymaj nagrywanie' : 'Rozpocznij dyktowanie głosowe'}
              aria-pressed={isListening}
            >
              {isSupported ? (
                <Mic size={34} aria-hidden="true" />
              ) : (
                <MicOff size={32} aria-hidden="true" />
              )}
            </button>
            <p className="muted-text">
              {!isSupported
                ? 'Rozpoznawanie mowy jest niedostępne w tej przeglądarce — wpisz serię poniżej.'
                : isListening
                  ? 'Słucham… dotknij, aby zatrzymać'
                  : 'Dotknij mikrofonu i powiedz serię po polsku'}
            </p>
          </div>

          {speechError && (
            <div className="alert-box alert-box-danger" role="alert">
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
              <span>{speechError}</span>
            </div>
          )}

          <div className="field-group">
            <label htmlFor="voice-transcript-input" className="field-label">
              Tekst serii (głos lub wpisanie ręczne)
            </label>
            <textarea
              id="voice-transcript-input"
              className="textarea"
              rows={2}
              value={transcript}
              onChange={(e) => {
                setTranscript(e.target.value);
                setApplyError(null);
              }}
              placeholder="Wpisz lub podyktuj, np. 80 kg 8 powt zapas 2 tempo 3-1-1"
            />
          </div>

          <div className="field-group">
            <span className="field-label">Szybkie przykłady</span>
            <div className="example-chip-list">
              {QUICK_EXAMPLES.map((example) => (
                <button
                  key={example}
                  type="button"
                  className="example-chip"
                  onClick={() => {
                    stopListening();
                    setTranscript(example);
                    setApplyError(null);
                  }}
                >
                  {example}
                </button>
              ))}
            </div>
          </div>

          {transcript.trim().length > 0 && (
            <div className="card-subtle form-grid" style={{ gap: 10 }}>
              <div className="inline-row" style={{ justifyContent: 'space-between' }}>
                <span className="field-label" style={{ margin: 0 }}>
                  Rozpoznane dane
                </span>
                <span className={`badge ${confidenceInfo.badgeClass}`}>
                  {confidenceInfo.label}
                </span>
              </div>

              <div className="parsed-grid">
                <div className="parsed-pill">
                  <span className="parsed-pill-label">Ćwiczenie</span>
                  <span className="parsed-pill-value">
                    {resolvedExerciseName ?? 'Brak'}
                  </span>
                </div>
                <div className="parsed-pill">
                  <span className="parsed-pill-label">Ciężar</span>
                  <span className="parsed-pill-value mono">
                    {parsed.weightKg !== undefined ? `${formatNumberPl(parsed.weightKg)} kg` : '—'}
                  </span>
                </div>
                <div className="parsed-pill">
                  <span className="parsed-pill-label">Powtórzenia</span>
                  <span className="parsed-pill-value mono">
                    {parsed.reps !== undefined ? parsed.reps : '—'}
                  </span>
                </div>
                <div className="parsed-pill">
                  <span className="parsed-pill-label">Zapas RIR</span>
                  <span className="parsed-pill-value mono">
                    {parsed.rir !== undefined ? parsed.rir : '—'}
                  </span>
                </div>
                <div className="parsed-pill">
                  <span className="parsed-pill-label">Tempo</span>
                  <span className="parsed-pill-value mono">
                    {parsed.tempo ?? '—'}
                  </span>
                </div>
                <div className="parsed-pill">
                  <span className="parsed-pill-label">Serie</span>
                  <span className="parsed-pill-value mono">
                    {parsed.setsCount}
                  </span>
                </div>
              </div>
            </div>
          )}

          {applyError && (
            <div className="alert-box alert-box-danger" role="alert">
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
              <span>{applyError}</span>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Anuluj
          </button>
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: 1 }}
            onClick={handleSave}
            disabled={!canSave}
          >
            <Check size={18} aria-hidden="true" />
            Zapisz serię
          </button>
        </div>
      </div>
    </div>
  );
}
