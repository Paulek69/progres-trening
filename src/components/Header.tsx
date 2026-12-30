import { Moon, Share2, Sun } from 'lucide-react';
import { useApp } from '../context/AppContext';

export interface HeaderProps {
  onOpenShare: () => void;
  onOpenBackup: () => void;
}

export function Header({ onOpenShare, onOpenBackup }: HeaderProps) {
  const { activeProfile, theme, toggleTheme } = useApp();
  const initial = activeProfile.name.trim().charAt(0).toUpperCase() || 'P';

  return (
    <header className="app-header">
      <div className="app-header-inner">
        <div className="brand-mark" aria-label="Progres">
          <svg
            width="30"
            height="30"
            viewBox="0 0 32 32"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <rect width="32" height="32" rx="9" fill="var(--primary)" />
            <path
              d="M9 21.5L13.5 16.5L17 19.5L23 11.5"
              stroke="white"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M18.5 11.5H23V16"
              stroke="white"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="brand-wordmark">Progres</span>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className="profile-pill"
            onClick={onOpenBackup}
            aria-label={`Profil: ${activeProfile.name}. Otwórz profile i kopię zapasową`}
            title="Profile i kopia zapasowa"
          >
            <span className="profile-avatar-dot" aria-hidden="true">
              {initial}
            </span>
            <span className="profile-pill-name">{activeProfile.name}</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onOpenShare}
            aria-label="Udostępnij plan"
            title="Udostępnij plan"
          >
            <Share2 size={16} aria-hidden="true" />
            <span className="header-share-label">Udostępnij</span>
          </button>

          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Przełącz na jasny motyw' : 'Przełącz na ciemny motyw'}
            title={theme === 'dark' ? 'Jasny motyw' : 'Ciemny motyw'}
          >
            {theme === 'dark' ? (
              <Sun size={19} aria-hidden="true" />
            ) : (
              <Moon size={19} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
