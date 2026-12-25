import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { NotificationBell } from '../notifications/NotificationBell.jsx';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/applications', label: 'Applications' },
  { to: '/interviews', label: 'Interviews' },
  { to: '/contacts', label: 'Contacts' },
  { to: '/documents', label: 'Documents' },
  { to: '/notifications', label: 'Notifications' },
  { to: '/analytics', label: 'Analytics' },
  { to: '/copilot', label: 'Career Copilot' },
  { to: '/resume-matcher', label: 'Resume Matcher' },
  { to: '/interview-trainer', label: 'Interview Trainer' },
  { to: '/profile', label: 'Profile' },
];

const ROUTE_TITLES = [
  { prefix: '/dashboard', title: 'Dashboard' },
  { prefix: '/applications/', title: 'Application Details' },
  { prefix: '/applications', title: 'Applications' },
  { prefix: '/interviews', title: 'Interviews' },
  { prefix: '/contacts/', title: 'Recruiter Details' },
  { prefix: '/contacts', title: 'Recruiter Contacts' },
  { prefix: '/documents', title: 'Documents' },
  { prefix: '/notifications', title: 'Notifications & Reminders' },
  { prefix: '/analytics', title: 'Analytics' },
  { prefix: '/copilot', title: 'Career Copilot' },
  { prefix: '/resume-matcher', title: 'AI Resume & Job Matcher' },
  { prefix: '/interview-trainer', title: 'AI Interview Trainer' },
  { prefix: '/profile', title: 'Profile & Settings' },
  { prefix: '/admin', title: 'Admin Dashboard' },
];

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'JT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AppLayout({ children }) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const pageTitle =
    ROUTE_TITLES.find((r) => location.pathname.startsWith(r.prefix))?.title || 'Job Track Pro';

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="app-shell">
      <div
        className={`sidebar-backdrop ${mobileOpen ? 'open' : ''}`}
        onClick={() => setMobileOpen(false)}
        aria-hidden="true"
      />

      <aside className={`app-sidebar ${mobileOpen ? 'open' : ''}`} aria-label="Primary navigation">
        <Link to="/dashboard" className="sidebar-brand">
          <span className="sidebar-brand-mark" aria-hidden="true">
            JT
          </span>
          <span>Job Track Pro</span>
        </Link>

        <nav className="sidebar-nav">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
            >
              <span>{item.label}</span>
            </NavLink>
          ))}
          {user?.role === 'admin' ? (
            <NavLink
              to="/admin"
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
            >
              <span>Admin</span>
            </NavLink>
          ) : null}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user">
            <div className="sidebar-avatar" aria-hidden="true">
              {getInitials(user?.name)}
            </div>
            <div className="sidebar-user-info">
              <div className="sidebar-user-name">{user?.name || 'User'}</div>
              <div className="sidebar-user-role">
                {user?.target_role || user?.email || 'Job Seeker'}
              </div>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm w-full"
            onClick={handleLogout}
          >
            Sign Out
          </button>
        </div>
      </aside>

      <div className="app-main">
        <header className="app-topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="btn btn-ghost btn-icon mobile-menu-btn"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileOpen}
            >
              ☰
            </button>
            <span className="topbar-title">{pageTitle}</span>
          </div>

          <div className="topbar-actions">
            <NotificationBell />
            <Link to="/applications?new=1" className="btn btn-primary btn-sm">
              + Add Application
            </Link>
          </div>
        </header>

        <main className="app-content">
          <div key={location.pathname} className="jt-page-transition">
            {children || <Outlet />}
          </div>
        </main>
      </div>
    </div>
  );
}
