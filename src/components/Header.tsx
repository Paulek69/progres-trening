import { ArrowLeftRight, Moon, Settings2, Share2, Sun } from 'lucide-react';
import { useApp } from '../context/AppContext';

export interface HeaderProps {
  onSwitchPerson: () => void;
  onOpenShare: () => void;
  onOpenBackup: () => void;
}

export function Header({ onSwitchPerson, onOpenShare, onOpenBackup }: HeaderProps) {
  const { activeProfile, theme, toggleTheme } = useApp();
  const initial = activeProfile.name.trim().charAt(0).toUpperCase() || 'P';

  return (
    <header className="app-header">
      <div className="app-header-inner">
        <button
          type="button"
          className="profile-switch-pill"
          onClick={onSwitchPerson}
          aria-label={`Zmień osobę (obecnie: ${activeProfile.name})`}
          title="Zmień osobę (Paweł / Oliwia)"
        >
          <span className="profile-switch-avatar" aria-hidden="true">
            {initial}
          </span>
          <span className="profile-switch-name">{activeProfile.name}</span>
          <ArrowLeftRight size={14} aria-hidden="true" className="profile-switch-icon" />
        </button>

        <div className="header-actions">
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onOpenShare}
            aria-label="Udostępnij plan"
            title="Udostępnij plan"
          >
            <Share2 size={18} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onOpenBackup}
            aria-label="Ustawienia i kopia"
            title="Ustawienia i kopia"
          >
            <Settings2 size={18} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Przełącz na jasny motyw' : 'Przełącz na ciemny motyw'}
            title={theme === 'dark' ? 'Jasny motyw' : 'Ciemny motyw'}
          >
            {theme === 'dark' ? (
              <Sun size={18} aria-hidden="true" />
            ) : (
              <Moon size={18} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
