import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { Icon } from './Icon';
import { initials } from '../lib/format';

interface NavItem { to: string; label: string; icon: string; end?: boolean }
interface NavGroup { title: string; items: NavItem[] }

function useTheme() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const stored = localStorage.getItem('gtn.theme');
    if (stored === 'light' || stored === 'dark') return stored;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('gtn.theme', theme);
  }, [theme]);
  return { theme, toggle: () => setTheme((t) => (t === 'dark' ? 'light' : 'dark')) };
}

export function Layout() {
  const { user, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => { setSidebarOpen(false); setMenuOpen(false); }, [location.pathname]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  if (!user) return null;

  const isSuper = user.role === 'super_admin';
  const groups: NavGroup[] = [
    { title: 'Overview', items: [{ to: '/dashboard', label: 'Overview', icon: 'overview' }] },
    {
      title: 'Operations',
      items: [
        { to: '/shipments', label: 'Shipments', icon: 'shipment', end: true },
        { to: '/shipments/new', label: 'Create shipment', icon: 'add' },
        { to: '/tracking', label: 'Tracking history', icon: 'tracking' },
      ],
    },
    {
      title: 'Finance',
      items: [
        { to: '/invoices', label: 'Invoices', icon: 'invoice' },
        { to: '/payments', label: 'Payments', icon: 'payment' },
        { to: '/receipts', label: 'Receipts', icon: 'receipt' },
        { to: '/outstanding', label: 'Outstanding balances', icon: 'clock' },
      ],
    },
    {
      title: 'Customers',
      items: [
        { to: '/quotes', label: 'Quote requests', icon: 'quote' },
        { to: '/enquiries', label: 'Customer enquiries', icon: 'enquiry' },
        { to: '/customers', label: 'Customers', icon: 'customers' },
      ],
    },
    {
      title: 'Administration',
      items: [
        ...(isSuper ? [{ to: '/users', label: 'Team and users', icon: 'team' }] : []),
        { to: '/emails', label: 'Email history', icon: 'email' },
        ...(isSuper ? [
          { to: '/activity', label: 'Activity logs', icon: 'activity' },
          { to: '/settings', label: 'Settings', icon: 'settings' },
        ] : []),
      ],
    },
  ];

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <img src="/brand/gtn-mark.svg" alt="" width="42" height="42" />
          </div>
          <div>
            <div className="brand-name">Global Transport Network</div>
            <div className="brand-sub">Operations console</div>
          </div>
        </div>
        <nav className="nav" aria-label="Main navigation">
          {groups.map((group) => (
            <div className="nav-group" key={group.title}>
              <div className="nav-title">{group.title}</div>
              {group.items.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                  <Icon name={item.icon} />
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <span className="dot" data-status="ok" /> API connected
        </div>
      </aside>

      {sidebarOpen && <button type="button" className="sidebar-scrim" aria-label="Close menu" onClick={() => setSidebarOpen(false)} />}

      <div className="main">
        <header className="topbar">
          <button type="button" className="icon-btn menu-btn" aria-label="Open menu" onClick={() => setSidebarOpen(true)}>
            <Icon name="menu" size={20} />
          </button>
          <div className="topbar-spacer" />
          <button type="button" className="icon-btn" aria-label={theme === 'dark' ? 'Switch to light appearance' : 'Switch to dark appearance'} onClick={toggle} title="Toggle appearance">
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={19} />
          </button>
          <div className="user-menu" ref={menuRef}>
            <button type="button" className="user-button" onClick={() => setMenuOpen((v) => !v)} aria-haspopup="menu" aria-expanded={menuOpen}>
              <span className="avatar">{initials(user.name)}</span>
              <span className="user-meta">
                <span className="user-name">{user.name}</span>
                <span className="user-role">{user.roleName}</span>
              </span>
              <Icon name="chevron" size={16} className="user-chevron" />
            </button>
            {menuOpen && (
              <div className="menu" role="menu">
                <div className="menu-head">
                  <strong>{user.name}</strong>
                  <span className="muted small">{user.email}</span>
                </div>
                <button type="button" className="menu-item" role="menuitem" onClick={() => navigate('/change-password')}>
                  <Icon name="lock" size={16} /> Change password
                </button>
                <button type="button" className="menu-item" role="menuitem" onClick={handleLogout}>
                  <Icon name="logout" size={16} /> Sign out
                </button>
              </div>
            )}
          </div>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
