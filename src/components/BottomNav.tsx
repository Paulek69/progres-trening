import { ClipboardList, Dumbbell, Search, TrendingUp } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { AppTab } from '../types/workout';

interface NavItem {
  id: AppTab;
  label: string;
  Icon: typeof Dumbbell;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'workout', label: 'Trening', Icon: Dumbbell },
  { id: 'history', label: 'Progres', Icon: TrendingUp },
  { id: 'routines', label: 'Plany', Icon: ClipboardList },
  { id: 'exercises', label: 'Ćwiczenia', Icon: Search },
];

export function BottomNav() {
  const { activeTab, setActiveTab, activeWorkout } = useApp();

  return (
    <nav className="bottom-nav" aria-label="Główna nawigacja">
      <div className="bottom-nav-inner">
        {NAV_ITEMS.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          const showLiveDot = id === 'workout' && activeWorkout !== null;

          return (
            <button
              key={id}
              type="button"
              className={`bottom-nav-btn${isActive ? ' bottom-nav-btn-active' : ''}`}
              onClick={() => setActiveTab(id)}
              aria-current={isActive ? 'page' : undefined}
            >
              <span className="bottom-nav-icon-wrap" aria-hidden="true">
                <Icon size={21} strokeWidth={isActive ? 2.4 : 2} />
                {showLiveDot && <span className="bottom-nav-live-dot" />}
              </span>
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
