import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { ToastProvider } from '../components/Toast';
import { TimerBar } from '../features/timeEntries/TimerBar';
import { TimerProvider } from '../features/timeEntries/TimerContext';
import { he } from '../i18n/he';
import { mainNav, routes, systemNav, type NavItem } from '../routes';

const NavList = ({ items, onNavigate }: { items: readonly NavItem[]; onNavigate: () => void }) => (
  <ul className="nav-list">
    {items.map((item) => (
      <li key={item.path}>
        <NavLink
          to={item.path}
          end={item.path === routes.dashboard()}
          onClick={onNavigate}
          className={({ isActive }) => (isActive ? 'nav-link nav-link--active' : 'nav-link')}
        >
          {item.label}
        </NavLink>
      </li>
    ))}
  </ul>
);

/**
 * Navigation on the right (first in RTL flow) and the routed screen beside it, under a top bar with the timer
 * (D-21). On a narrow window the navigation folds behind a "menu" button.
 */
export const AppLayout = () => {
  const [menuOpen, setMenuOpen] = useState(false);
  const close = () => setMenuOpen(false);
  return (
    <ToastProvider>
      <TimerProvider>
        <div className={menuOpen ? 'app-shell app-shell--menu-open' : 'app-shell'}>
          <aside className="app-sidebar" id="app-sidebar">
            <div className="app-brand">{he.app.name}</div>
            <nav aria-label={he.nav.label}>
              <NavList items={mainNav} onNavigate={close} />
              <div className="nav-section-title">{he.nav.systemSection}</div>
              <NavList items={systemNav} onNavigate={close} />
            </nav>
          </aside>
          <div className="app-column">
            <header className="app-topbar">
              <button type="button" className="button button--ghost app-menu-button" aria-expanded={menuOpen} aria-controls="app-sidebar" onClick={() => setMenuOpen((open) => !open)}>
                ☰ {he.nav.menu}
              </button>
              <TimerBar />
            </header>
            <main className="app-main">
              <Outlet />
            </main>
          </div>
        </div>
      </TimerProvider>
    </ToastProvider>
  );
};
