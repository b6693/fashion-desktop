import { NavLink, Outlet } from 'react-router-dom';
import { ToastProvider } from '../components/Toast';
import { he } from '../i18n/he';
import { mainNav, routes, systemNav, type NavItem } from '../routes';

const NavList = ({ items }: { items: readonly NavItem[] }) => (
  <ul className="nav-list">
    {items.map((item) => (
      <li key={item.path}>
        <NavLink
          to={item.path}
          end={item.path === routes.dashboard()}
          className={({ isActive }) => (isActive ? 'nav-link nav-link--active' : 'nav-link')}
        >
          {item.label}
        </NavLink>
      </li>
    ))}
  </ul>
);

/** Fixed navigation on the right (first in RTL flow) and the routed screen beside it. */
export const AppLayout = () => (
  <ToastProvider>
    <div className="app-shell">
      <aside className="app-sidebar">
        <div className="app-brand">{he.app.name}</div>
        <nav aria-label={he.nav.label}>
          <NavList items={mainNav} />
          <div className="nav-section-title">{he.nav.systemSection}</div>
          <NavList items={systemNav} />
        </nav>
      </aside>
      <main className="app-main">
        <Outlet />
      </main>
    </div>
  </ToastProvider>
);
