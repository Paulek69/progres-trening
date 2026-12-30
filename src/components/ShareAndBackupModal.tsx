import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Plus,
  Send,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { buildShareUrl, decodeSharedRoutine } from '../lib/shareCodec';
import type { ProgressionStyle, SharedRoutinePayload } from '../types/workout';

type ModalTab = 'share' | 'import' | 'backup';

const PROGRESSION_OPTIONS: Array<{
  id: ProgressionStyle;
  title: string;
  desc: string;
}> = [
  {
    id: 'balanced',
    title: 'Zbalansowany',
    desc: 'Podwójna progresja: powtórzenia, potem ciężar',
  },
  {
    id: 'strength',
    title: 'Siła',
    desc: 'Szybsze dokładanie obciążenia przy niższym zapasie',
  },
  {
    id: 'hypertrophy',
    title: 'Hipertrofia',
    desc: 'Pełny zakres powtórzeń przed zmianą ciężaru',
  },
];

async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.focus();
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export interface ShareAndBackupModalProps {
  isOpen: boolean;
  initialTab?: ModalTab;
  preselectedRoutineId?: string | null;
  incomingPayload?: SharedRoutinePayload | null;
  onClose: () => void;
  onClearIncoming?: () => void;
}

export function ShareAndBackupModal({
  isOpen,
  initialTab = 'share',
  preselectedRoutineId = null,
  incomingPayload = null,
  onClose,
  onClearIncoming,
}: ShareAndBackupModalProps) {
  const {
    routines,
    profiles,
    activeProfile,
    createProfile,
    switchProfile,
    renameProfile,
    setProgressionStyle,
    importSharedRoutines,
    exportBackupJson,
    importBackupJson,
    resetActiveProfileHistory,
    showToast,
  } = useApp();

  const [tab, setTab] = useState<ModalTab>(initialTab);

  // Share tab state
  const [selectedScope, setSelectedScope] = useState<string>('__all__');
  const [shareTitle, setShareTitle] = useState('');
  const [shareAuthor, setShareAuthor] = useState(activeProfile.name);
  const [shareUrl, setShareUrl] = useState('');
  const [shareLoading, setShareLoading] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Import tab state
  const [pasteInput, setPasteInput] = useState('');
  const [decodedPreview, setDecodedPreview] = useState<SharedRoutinePayload | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importLoading, setImportLoading] = useState(false);

  // Backup / profile tab state
  const [newProfileName, setNewProfileName] = useState('');
  const [renameValue, setRenameValue] = useState(activeProfile.name);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const wasOpenRef = useRef(false);
  const lastIncomingRef = useRef<SharedRoutinePayload | null>(null);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      lastIncomingRef.current = null;
      return;
    }

    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      lastIncomingRef.current = incomingPayload ?? null;
      setTab(incomingPayload ? 'import' : initialTab);
      setShareAuthor(activeProfile.name);
      setRenameValue(activeProfile.name);
      setShareError(null);
      setImportError(null);
      setBackupError(null);
      setCopied(false);

      if (preselectedRoutineId && routines.some((r) => r.id === preselectedRoutineId)) {
        const target = routines.find((r) => r.id === preselectedRoutineId);
        setSelectedScope(preselectedRoutineId);
        setShareTitle(target ? target.name : 'Mój plan treningowy');
      } else {
        setSelectedScope('__all__');
        setShareTitle('Mój zestaw treningowy');
      }
      setDecodedPreview(incomingPayload ?? null);
    } else if (incomingPayload && incomingPayload !== lastIncomingRef.current) {
      lastIncomingRef.current = incomingPayload;
      setTab('import');
      setDecodedPreview(incomingPayload);
    }
  }, [isOpen, initialTab, preselectedRoutineId, incomingPayload, activeProfile.name, routines]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const routinesToShare = useMemo(() => {
    if (selectedScope === '__all__') return routines;
    return routines.filter((r) => r.id === selectedScope);
  }, [routines, selectedScope]);

  const activePayload: SharedRoutinePayload | null = useMemo(() => {
    if (routinesToShare.length === 0) return null;
    const defaultTitle =
      selectedScope === '__all__'
        ? 'Mój zestaw treningowy'
        : routinesToShare[0].name;
    return {
      v: 1,
      author: shareAuthor.trim() || activeProfile.name,
      title: shareTitle.trim() || defaultTitle,
      description:
        routinesToShare.length === 1
          ? routinesToShare[0].notes
          : `${routinesToShare.length} dni treningowych`,
      routines: routinesToShare.map(({ name, splitGroup, orderIndex, notes, exercises }) => ({
        name,
        splitGroup,
        orderIndex,
        notes,
        exercises,
      })),
    };
  }, [routinesToShare, selectedScope, shareAuthor, shareTitle, activeProfile.name]);

  useEffect(() => {
    if (!isOpen || tab !== 'share' || !activePayload) {
      setShareUrl('');
      return;
    }

    let cancelled = false;
    setShareLoading(true);
    setShareError(null);
    setCopied(false);

    buildShareUrl(activePayload)
      .then((url) => {
        if (!cancelled) {
          setShareUrl(url);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setShareError('Nie udało się wygenerować linku do udostępnienia.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setShareLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, tab, activePayload]);

  if (!isOpen) return null;

  const activeImportPayload = decodedPreview ?? incomingPayload;

  const handleCopyUrl = async () => {
    if (!shareUrl) return;
    const ok = await copyText(shareUrl);
    if (ok) {
      setCopied(true);
      showToast('Skopiowano link do planu', 'success');
      window.setTimeout(() => setCopied(false), 2400);
    } else {
      showToast('Zaznacz i skopiuj link ręcznie', 'info');
    }
  };

  const handleNativeShare = async () => {
    if (!shareUrl || !canNativeShare) return;
    try {
      await navigator.share({
        title: activePayload?.title ?? 'Plan treningowy',
        text: `Wysyłam Ci plan treningowy „${activePayload?.title ?? 'Progres'}”`,
        url: shareUrl,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  const handleDecodePaste = async () => {
    setImportError(null);
    const raw = pasteInput.trim();
    if (!raw) {
      setImportError('Wklej link lub kod planu.');
      return;
    }
    setImportLoading(true);
    try {
      const payload = await decodeSharedRoutine(raw);
      setDecodedPreview(payload);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Nie udało się odczytać podanego planu.'
      );
    } finally {
      setImportLoading(false);
    }
  };

  const handleAcceptImport = () => {
    if (!activeImportPayload) return;
    const count = importSharedRoutines(activeImportPayload);
    if (count > 0) {
      setPasteInput('');
      setDecodedPreview(null);
      onClearIncoming?.();
      onClose();
    }
  };

  const handleCreateProfile = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = newProfileName.trim();
    if (!trimmed) return;
    createProfile(trimmed);
    setNewProfileName('');
    setRenameValue(trimmed);
  };

  const handleRenameProfile = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = renameValue.trim();
    if (!trimmed) return;
    renameProfile(trimmed);
  };

  const handleExportBackup = () => {
    setBackupError(null);
    try {
      const data = exportBackupJson();
      const blob = new Blob([data], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      const today = new Date().toISOString().slice(0, 10);
      anchor.href = url;
      anchor.download = `progres-kopia-${today}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
      showToast('Pobrano kopię zapasową', 'success');
    } catch {
      setBackupError('Nie udało się wygenerować pliku kopii zapasowej.');
    }
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    setBackupError(null);
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      importBackupJson(text);
    } catch (err) {
      setBackupError(
        err instanceof Error ? err.message : 'Plik kopii jest nieprawidłowy.'
      );
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
      onClick={onClose}
    >
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="share-modal-title" className="modal-title">
            Udostępnianie i profile
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Zamknij okno"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="modal-body">
          <div className="tab-bar" role="tablist" aria-label="Sekcje udostępniania i kopii">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'share'}
              className={`tab-pill${tab === 'share' ? ' tab-pill-active' : ''}`}
              onClick={() => setTab('share')}
            >
              Udostępnij
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'import'}
              className={`tab-pill${tab === 'import' ? ' tab-pill-active' : ''}`}
              onClick={() => setTab('import')}
            >
              Odbierz plan
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'backup'}
              className={`tab-pill${tab === 'backup' ? ' tab-pill-active' : ''}`}
              onClick={() => setTab('backup')}
            >
              Profile i kopia
            </button>
          </div>

          {tab === 'share' && (
            <div className="form-grid" style={{ gap: 14 }}>
              {routines.length === 0 ? (
                <div className="empty-state">
                  <p className="section-title">Brak planów do wysłania</p>
                  <p className="muted-text">
                    Dodaj lub utwórz plan w zakładce Plany, aby wygenerować link.
                  </p>
                </div>
              ) : (
                <>
                  <div className="field-group">
                    <label htmlFor="share-scope" className="field-label">
                      Co chcesz udostępnić?
                    </label>
                    <select
                      id="share-scope"
                      className="select"
                      value={selectedScope}
                      onChange={(e) => {
                        const value = e.target.value;
                        setSelectedScope(value);
                        if (value === '__all__') {
                          setShareTitle('Mój zestaw treningowy');
                        } else {
                          const found = routines.find((r) => r.id === value);
                          if (found) setShareTitle(found.name);
                        }
                      }}
                    >
                      <option value="__all__">
                        Cały mój zestaw ({routines.length}{' '}
                        {routines.length === 1
                          ? 'plan'
                          : routines.length % 10 >= 2 &&
                              routines.length % 10 <= 4 &&
                              (routines.length % 100 < 10 || routines.length % 100 >= 20)
                            ? 'plany'
                            : 'planów'})
                      </option>
                      {routines.map((routine) => (
                        <option key={routine.id} value={routine.id}>
                          {routine.name} ({routine.exercises.length} ćw.)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="split-2">
                    <div className="field-group">
                      <label htmlFor="share-title" className="field-label">
                        Tytuł (opcjonalnie)
                      </label>
                      <input
                        id="share-title"
                        className="input"
                        value={shareTitle}
                        onChange={(e) => setShareTitle(e.target.value)}
                        placeholder="np. Plan FBW"
                      />
                    </div>
                    <div className="field-group">
                      <label htmlFor="share-author" className="field-label">
                        Autor
                      </label>
                      <input
                        id="share-author"
                        className="input"
                        value={shareAuthor}
                        onChange={(e) => setShareAuthor(e.target.value)}
                        placeholder="Twoje imię"
                      />
                    </div>
                  </div>

                  {shareError && (
                    <div className="alert-box alert-box-danger" role="alert">
                      <AlertCircle size={18} style={{ flexShrink: 0 }} aria-hidden="true" />
                      <span>{shareError}</span>
                    </div>
                  )}

                  <div className="field-group">
                    <label htmlFor="share-url-output" className="field-label">
                      Gotowy link do planu
                    </label>
                    <input
                      id="share-url-output"
                      className="input mono"
                      readOnly
                      value={shareLoading ? 'Generowanie linku…' : shareUrl}
                      onFocus={(e) => e.currentTarget.select()}
                      style={{ fontSize: '0.8rem' }}
                    />
                  </div>

                  <div className="inline-row-wrap">
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ flex: 1 }}
                      onClick={handleCopyUrl}
                      disabled={!shareUrl || shareLoading}
                    >
                      {copied ? (
                        <Check size={18} aria-hidden="true" />
                      ) : (
                        <Copy size={18} aria-hidden="true" />
                      )}
                      {copied ? 'Skopiowano' : 'Kopiuj link'}
                    </button>

                    {canNativeShare && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ flex: 1 }}
                        onClick={handleNativeShare}
                        disabled={!shareUrl || shareLoading}
                      >
                        <Send size={17} aria-hidden="true" />
                        Wyślij dziewczynie
                      </button>
                    )}
                  </div>
                  <p className="muted-text">
                    Każda osoba, która otworzy ten link, zapisze plan jednym kliknięciem na własnym urządzeniu.
                  </p>
                </>
              )}
            </div>
          )}

          {tab === 'import' && (
            <div className="form-grid" style={{ gap: 14 }}>
              {activeImportPayload ? (
                <>
                  <div className="share-preview-card">
                    <div className="inline-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div>
                        <h3 className="section-title">{activeImportPayload.title}</h3>
                        <p className="muted-text">
                          Od: {activeImportPayload.author || 'Nieznany'}
                        </p>
                      </div>
                      <span className="badge badge-blue">
                        {activeImportPayload.routines.length}{' '}
                        {activeImportPayload.routines.length === 1 ? 'dzień' : 'dni'}
                      </span>
                    </div>

                    {activeImportPayload.description && (
                      <p className="muted-text">{activeImportPayload.description}</p>
                    )}

                    <div className="form-grid" style={{ gap: 8 }}>
                      {activeImportPayload.routines.map((routine, idx) => (
                        <div key={`${routine.name}-${idx}`} className="share-routine-item">
                          <div className="inline-row" style={{ justifyContent: 'space-between' }}>
                            <strong style={{ fontSize: '0.9rem' }}>{routine.name}</strong>
                            <span className="badge badge-neutral">
                              {routine.exercises.length} ćw.
                            </span>
                          </div>
                          <span className="muted-text" style={{ fontSize: '0.8rem' }}>
                            {routine.exercises.length > 0
                              ? routine.exercises.map((ex) => ex.name).join(' · ')
                              : 'Brak ćwiczeń'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    className="btn btn-success btn-block"
                    onClick={handleAcceptImport}
                  >
                    <Check size={18} aria-hidden="true" />
                    Zapisz do moich planów
                  </button>

                  <button
                    type="button"
                    className="btn btn-ghost btn-block"
                    onClick={() => {
                      setDecodedPreview(null);
                      onClearIncoming?.();
                    }}
                  >
                    Wklej inny link
                  </button>
                </>
              ) : (
                <>
                  <div className="field-group">
                    <label htmlFor="import-paste-area" className="field-label">
                      Link lub kod udostępnionego planu
                    </label>
                    <textarea
                      id="import-paste-area"
                      className="textarea mono"
                      style={{ fontSize: '0.8rem' }}
                      value={pasteInput}
                      onChange={(e) => {
                        setPasteInput(e.target.value);
                        setImportError(null);
                      }}
                      placeholder="Wklej tutaj link otrzymany od innej osoby..."
                    />
                  </div>

                  {importError && (
                    <div className="alert-box alert-box-danger" role="alert">
                      <AlertCircle size={18} style={{ flexShrink: 0 }} aria-hidden="true" />
                      <span>{importError}</span>
                    </div>
                  )}

                  <button
                    type="button"
                    className="btn btn-primary btn-block"
                    onClick={handleDecodePaste}
                    disabled={importLoading}
                  >
                    {importLoading ? 'Wczytywanie…' : 'Wczytaj plan'}
                  </button>
                </>
              )}
            </div>
          )}

          {tab === 'backup' && (
            <div className="form-grid" style={{ gap: 18 }}>
              <div className="field-group">
                <span className="field-label">Aktywne profile</span>
                <div className="profile-list">
                  {profiles.map((profile) => {
                    const isCurrent = profile.id === activeProfile.id;
                    return (
                      <button
                        key={profile.id}
                        type="button"
                        className={`profile-item${isCurrent ? ' profile-item-active' : ''}`}
                        onClick={() => {
                          switchProfile(profile.id);
                          setRenameValue(profile.name);
                        }}
                      >
                        <div className="inline-row">
                          <span className="profile-avatar-dot" aria-hidden="true">
                            {profile.name.trim().charAt(0).toUpperCase() || 'P'}
                          </span>
                          <span style={{ fontWeight: 700 }}>{profile.name}</span>
                        </div>
                        {isCurrent && (
                          <span className="badge badge-blue">
                            <UserCheck size={13} aria-hidden="true" />
                            Aktywny
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <form className="field-group" onSubmit={handleCreateProfile}>
                <label htmlFor="new-profile-name" className="field-label">
                  Nowy profil
                </label>
                <div className="inline-row">
                  <input
                    id="new-profile-name"
                    className="input"
                    value={newProfileName}
                    onChange={(e) => setNewProfileName(e.target.value)}
                    placeholder="np. Dziewczyna"
                  />
                  <button
                    type="submit"
                    className="btn btn-secondary"
                    disabled={!newProfileName.trim()}
                  >
                    <Plus size={18} aria-hidden="true" />
                    Dodaj
                  </button>
                </div>
              </form>

              <form className="field-group" onSubmit={handleRenameProfile}>
                <label htmlFor="rename-profile-name" className="field-label">
                  Zmień nazwę bieżącego profilu
                </label>
                <div className="inline-row">
                  <input
                    id="rename-profile-name"
                    className="input"
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    placeholder="Nazwa profilu"
                  />
                  <button
                    type="submit"
                    className="btn btn-secondary"
                    disabled={!renameValue.trim() || renameValue.trim() === activeProfile.name}
                  >
                    Zapisz
                  </button>
                </div>
              </form>

              <div className="field-group">
                <span className="field-label">Styl progresji</span>
                <div className="style-option-grid" role="radiogroup" aria-label="Styl progresji">
                  {PROGRESSION_OPTIONS.map((option) => {
                    const active = activeProfile.progressionStyle === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={`style-option-btn${active ? ' style-option-btn-active' : ''}`}
                        onClick={() => setProgressionStyle(option.id)}
                      >
                        <strong style={{ fontSize: '0.875rem' }}>{option.title}</strong>
                        <span className="muted-text" style={{ fontSize: '0.75rem', lineHeight: 1.35 }}>
                          {option.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="card-subtle form-grid" style={{ gap: 10 }}>
                <span className="field-label">Kopia zapasowa danych</span>
                <p className="muted-text" style={{ fontSize: '0.8125rem' }}>
                  Zapisz wszystkie profile, plany i historię do pliku lub przywróć je na nowym telefonie.
                </p>

                {backupError && (
                  <div className="alert-box alert-box-danger" role="alert">
                    <AlertCircle size={18} style={{ flexShrink: 0 }} aria-hidden="true" />
                    <span>{backupError}</span>
                  </div>
                )}

                <div className="inline-row-wrap">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ flex: 1 }}
                    onClick={handleExportBackup}
                  >
                    <Download size={17} aria-hidden="true" />
                    Eksportuj (.json)
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ flex: 1 }}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload size={17} aria-hidden="true" />
                    Importuj (.json)
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    className="sr-only"
                    onChange={handleImportFile}
                    aria-label="Wybierz plik kopii zapasowej"
                  />
                </div>
              </div>

              <div className="card-subtle form-grid" style={{ gap: 10 }}>
                <span className="field-label" style={{ color: 'var(--target-ink)' }}>
                  Zacznij od nowa ({activeProfile.name})
                </span>
                <p className="muted-text" style={{ fontSize: '0.8125rem', margin: 0 }}>
                  Czyści historię treningów i oceny AI tylko dla profilu {activeProfile.name}. Plan pozostaje bez zmian i wraca do Treningu 1.
                </p>
                {!confirmReset ? (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ color: 'var(--target-ink)', borderColor: 'var(--target-border)' }}
                    onClick={() => setConfirmReset(true)}
                  >
                    Zacznij od nowa (wyczyść historię)
                  </button>
                ) : (
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ flex: 1 }}
                      onClick={() => setConfirmReset(false)}
                    >
                      Anuluj
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      style={{ flex: 1 }}
                      onClick={() => {
                        resetActiveProfileHistory();
                        setConfirmReset(false);
                        onClose();
                      }}
                    >
                      Tak, wyczyść
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
