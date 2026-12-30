import { Volume2, VolumeX } from 'lucide-react';
import { useApp } from '../context/AppContext';

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function RestTimerBar() {
  const { restTimer, adjustRest, skipRest, toggleRestMute } = useApp();

  if (!restTimer) return null;

  const progress =
    restTimer.totalSeconds > 0
      ? Math.max(0, Math.min(100, (restTimer.remainingSeconds / restTimer.totalSeconds) * 100))
      : 0;

  return (
    <aside className="rest-timer-bar" aria-label="Licznik przerwy" role="status">
      <div className="rest-timer-content">
        <div className="rest-timer-info">
          <span className="rest-timer-clock">{formatClock(restTimer.remainingSeconds)}</span>
          <div className="rest-timer-meta">
            <span className="rest-timer-label">Przerwa</span>
            <span className="rest-timer-exercise">
              {restTimer.exerciseName || 'Odpoczynek'}
            </span>
          </div>
        </div>

        <div className="rest-timer-controls">
          <button
            type="button"
            className="btn btn-secondary btn-sm mono"
            onClick={() => adjustRest(-15)}
            aria-label="Skróć przerwę o 15 sekund"
          >
            -15s
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm mono"
            onClick={() => adjustRest(15)}
            aria-label="Wydłuż przerwę o 15 sekund"
          >
            +15s
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={toggleRestMute}
            aria-label={restTimer.muted ? 'Włącz dźwięk licznika' : 'Wycisz dźwięk licznika'}
            title={restTimer.muted ? 'Włącz dźwięk' : 'Wycisz'}
            style={{ minWidth: 40, width: 40, height: 40 }}
          >
            {restTimer.muted ? (
              <VolumeX size={17} aria-hidden="true" />
            ) : (
              <Volume2 size={17} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={skipRest}
          >
            Pomiń
          </button>
        </div>
      </div>

      <div className="rest-timer-progress" aria-hidden="true">
        <div
          className="rest-timer-progress-fill"
          style={{ width: `${progress}%` }}
        />
      </div>
    </aside>
  );
}
