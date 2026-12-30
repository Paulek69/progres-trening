import React, { Component, useCallback, useEffect, useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { RestTimerBar } from './components/RestTimerBar';
import { VoiceDictationModal } from './components/VoiceDictationModal';
import { ShareAndBackupModal } from './components/ShareAndBackupModal';
import { ProfileChooserScreen } from './components/ProfileChooserScreen';
import { WorkoutView } from './views/WorkoutView';
import { RoutinesView } from './views/RoutinesView';
import { HistoryView } from './views/HistoryView';
import { ExercisesView } from './views/ExercisesView';
import { normalizePolishText } from './data/exercises';
import {
  decodeSharedRoutine,
  extractShareParamFromUrl,
} from './lib/shareCodec';
import type { LoggedExercise, SharedRoutinePayload } from './types/workout';

const SESSION_PICK_KEY = 'progres_session_profile_picked';

interface ErrorBoundaryState {
  hasError: boolean;
}

class AppErrorBoundary extends Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="app-shell"
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
          }}
        >
          <div
            className="card"
            style={{
              maxWidth: 400,
              width: '100%',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>
              Coś poszło nie tak
            </h1>
            <p className="muted-text" style={{ margin: 0, fontSize: 14 }}>
              Wystąpił nieoczekiwany błąd wyświetlania. Twoje zapisane treningi są bezpieczne.
            </p>
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => window.location.reload()}
            >
              Odśwież aplikację
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function clearQueryParam(paramName: string) {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(paramName)) return;
    url.searchParams.delete(paramName);
    const clean = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(null, '', clean);
  } catch {
    // Ignore history API restrictions
  }
}

function clearShareQueryParam() {
  clearQueryParam('share');
}

function readSessionPicked(): boolean {
  try {
    return window.sessionStorage.getItem(SESSION_PICK_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSessionPicked(value: boolean) {
  try {
    if (value) {
      window.sessionStorage.setItem(SESSION_PICK_KEY, '1');
    } else {
      window.sessionStorage.removeItem(SESSION_PICK_KEY);
    }
  } catch {
    // Ignore sessionStorage restrictions
  }
}

const AppContent: React.FC = () => {
  const {
    isReady,
    activeTab,
    setActiveTab,
    profiles,
    activeProfile,
    switchProfile,
    toast,
    showToast,
  } = useApp();

  const [profilePicked, setProfilePicked] = useState<boolean>(() => readSessionPicked());
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceTarget, setVoiceTarget] = useState<LoggedExercise | null>(null);

  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareModalTab, setShareModalTab] = useState<'share' | 'import' | 'backup'>('share');
  const [preselectedRoutineId, setPreselectedRoutineId] = useState<string | null>(null);
  const [incomingPayload, setIncomingPayload] = useState<SharedRoutinePayload | null>(null);

  // Handle ?profile=pawel | oliwia | oliwka shortcut
  useEffect(() => {
    if (!isReady) return;
    try {
      const url = new URL(window.location.href);
      const requested = url.searchParams.get('profile');
      if (!requested) return;
      let needle = normalizePolishText(requested);
      if (needle === 'oliwka') needle = 'oliwia';
      const matched = profiles.find(
        (p) =>
          normalizePolishText(p.id) === needle ||
          normalizePolishText(p.name) === needle,
      );
      if (matched) {
        if (matched.id !== activeProfile.id) {
          switchProfile(matched.id);
        }
        writeSessionPicked(true);
        setProfilePicked(true);
      }
      clearQueryParam('profile');
    } catch {
      // Ignore malformed URLs
    }
  }, [isReady, profiles, activeProfile.id, switchProfile]);

  useEffect(() => {
    const rawShare = extractShareParamFromUrl();
    if (!rawShare) return;

    let cancelled = false;
    decodeSharedRoutine(rawShare)
      .then((payload) => {
        if (cancelled) return;
        writeSessionPicked(true);
        setProfilePicked(true);
        setIncomingPayload(payload);
        setShareModalTab('import');
        setShareModalOpen(true);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Nie udało się odczytać udostępnionego planu.';
        showToast(msg, 'error');
        clearShareQueryParam();
      });

    return () => {
      cancelled = true;
    };
  }, [showToast]);

  const handleChooseProfile = useCallback(
    (profileId: string) => {
      if (profileId !== activeProfile.id) {
        switchProfile(profileId);
      }
      setActiveTab('workout');
      writeSessionPicked(true);
      setProfilePicked(true);
    },
    [activeProfile.id, switchProfile, setActiveTab],
  );

  const handleSwitchPerson = useCallback(() => {
    writeSessionPicked(false);
    setProfilePicked(false);
  }, []);

  const handleOpenVoice = useCallback((target?: LoggedExercise | null) => {
    setVoiceTarget(target ?? null);
    setVoiceOpen(true);
  }, []);

  const handleOpenShare = useCallback((routineId?: string) => {
    setPreselectedRoutineId(routineId ?? null);
    setShareModalTab('share');
    setShareModalOpen(true);
  }, []);

  const handleOpenBackup = useCallback(() => {
    setPreselectedRoutineId(null);
    setShareModalTab('backup');
    setShareModalOpen(true);
  }, []);

  const handleCloseShareModal = useCallback(() => {
    setShareModalOpen(false);
    if (incomingPayload) {
      setIncomingPayload(null);
      clearShareQueryParam();
    }
  }, [incomingPayload]);

  const handleClearIncoming = useCallback(() => {
    setIncomingPayload(null);
    clearShareQueryParam();
  }, []);

  if (!isReady) {
    return (
      <div
        className="app-shell"
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <p className="muted-text" style={{ fontSize: 15, fontWeight: 600 }}>
          Ładowanie...
        </p>
      </div>
    );
  }

  if (!profilePicked) {
    return <ProfileChooserScreen onSelect={handleChooseProfile} />;
  }

  return (
    <div className="app-shell">
      <Header
        onSwitchPerson={handleSwitchPerson}
        onOpenShare={() => handleOpenShare()}
        onOpenBackup={handleOpenBackup}
      />

      <main className="app-main">
        {activeTab === 'workout' && (
          <WorkoutView
            onOpenVoice={handleOpenVoice}
            onOpenShare={handleOpenShare}
          />
        )}
        {activeTab === 'routines' && (
          <RoutinesView onOpenShare={handleOpenShare} />
        )}
        {activeTab === 'history' && <HistoryView />}
        {activeTab === 'exercises' && <ExercisesView />}
      </main>

      <RestTimerBar />
      <BottomNav />

      <VoiceDictationModal
        isOpen={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        targetExercise={voiceTarget}
      />

      <ShareAndBackupModal
        isOpen={shareModalOpen}
        initialTab={shareModalTab}
        preselectedRoutineId={preselectedRoutineId}
        incomingPayload={incomingPayload}
        onClose={handleCloseShareModal}
        onClearIncoming={handleClearIncoming}
      />

      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className={`toast-banner ${
            toast.tone === 'success'
              ? 'toast-banner-success'
              : toast.tone === 'error'
                ? 'toast-banner-error'
                : 'toast-banner-info'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
};

export function App() {
  return (
    <AppErrorBoundary>
      <AppProvider>
        <AppContent />
      </AppProvider>
    </AppErrorBoundary>
  );
}

export default App;
