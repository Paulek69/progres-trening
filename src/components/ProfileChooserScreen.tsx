import { ArrowRight } from 'lucide-react';
import { useApp } from '../context/AppContext';

export interface ProfileChooserScreenProps {
  onSelect: (profileId: string) => void;
}

export function ProfileChooserScreen({ onSelect }: ProfileChooserScreenProps) {
  const { profiles } = useApp();

  const orderedProfiles = [...profiles].sort((a, b) => {
    if (a.id === 'pawel') return -1;
    if (b.id === 'pawel') return 1;
    if (a.id === 'oliwia') return -1;
    if (b.id === 'oliwia') return 1;
    return a.name.localeCompare(b.name, 'pl');
  });

  return (
    <div className="profile-chooser">
      <div className="profile-chooser-inner">
        <div className="chooser-brand">
          <svg
            width="48"
            height="48"
            viewBox="0 0 32 32"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <rect width="32" height="32" rx="9" fill="#1D72F3" />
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
          <span className="chooser-title">Kto dzisiaj trenuje?</span>
        </div>

        <div className="chooser-cards">
          {orderedProfiles.map((profile) => {
            const isOliwia =
              profile.id === 'oliwia' ||
              profile.id === 'oliwka' ||
              profile.name.toLowerCase().includes('oliw');
            const isPawel =
              profile.id === 'pawel' ||
              profile.name.toLowerCase().includes('pawe');

            const cardClass = isOliwia
              ? 'chooser-card chooser-card-oliwia'
              : isPawel
                ? 'chooser-card chooser-card-pawel'
                : 'chooser-card chooser-card-default';

            const planLabel = isOliwia
              ? 'Plan Oliwii · 2 dni'
              : isPawel
                ? 'Plan v3 · 3 dni'
                : 'Twój plan';

            return (
              <button
                key={profile.id}
                type="button"
                className={cardClass}
                onClick={() => onSelect(profile.id)}
              >
                <div className="chooser-card-left">
                  <span className="chooser-avatar" aria-hidden="true">
                    {profile.name.trim().charAt(0).toUpperCase()}
                  </span>
                  <div className="chooser-card-text">
                    <span className="chooser-name">{profile.name}</span>
                    <span className="chooser-meta">{planLabel}</span>
                  </div>
                </div>
                <ArrowRight size={24} aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
