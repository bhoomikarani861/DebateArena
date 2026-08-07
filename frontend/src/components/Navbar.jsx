import React, { useState, useEffect } from 'react';
import { Bell, User, LogOut, Settings, Sparkles, Moon, Sun, Archive, Download } from 'lucide-react';
import { fetchNotifications, markAllNotificationsRead } from '../api';

/**
 * Top navigation bar with logo, PWA install button, notification bell, and user profile dropdown.
 */
export default function Navbar({ currentUser, onLogout, onViewProfile, onViewArchived, notificationCount, onToggleNotifications, theme, onToggleTheme }) {
  const [showDropdown, setShowDropdown] = useState(false);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);

  useEffect(() => {
    // Check if running as standalone PWA
    if (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone) {
      setIsInstalled(true);
    }

    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  }, []);

  const handleInstallClick = async () => {
    if (installPrompt) {
      installPrompt.prompt();
      const choiceResult = await installPrompt.userChoice;
      if (choiceResult.outcome === 'accepted') {
        setInstallPrompt(null);
        setIsInstalled(true);
      }
    } else {
      setShowInstallModal(true);
    }
  };

  const initials = currentUser?.name
    ? currentUser.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
    : '??';

  return (
    <>
      <nav className="glass navbar" style={{ borderBottom: '1px solid var(--border-color)', padding: '0.75rem 2rem', position: 'sticky', top: 0, zIndex: 100 }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          {/* Logo */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', cursor: 'pointer' }} onClick={() => window.location.reload()}>
            <div style={{ background: 'linear-gradient(135deg, var(--primary) 0%, var(--secondary) 100%)', width: '36px', height: '36px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Sparkles size={18} color="#fff" />
            </div>
            <span style={{ fontSize: '1.25rem', fontWeight: 800, background: 'linear-gradient(135deg, #fff 30%, #a5b4fc 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>FairSplit</span>
          </div>

          {/* Right Side Actions */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            {/* PWA Install Button */}
            <button
              className="btn btn-secondary"
              onClick={handleInstallClick}
              style={{ fontSize: '0.8rem', padding: '0.4rem 0.75rem', display: 'flex', alignItems: 'center', gap: '0.35rem', background: isInstalled ? 'rgba(16, 185, 129, 0.15)' : undefined, color: isInstalled ? 'var(--success)' : undefined }}
              title="Install FairSplit as PWA App"
            >
              <Download size={14} color={isInstalled ? 'var(--success)' : 'var(--primary)'} />
              <span>{isInstalled ? 'App Installed' : 'Install App'}</span>
            </button>

          {/* Theme Toggle */}
          <button
            className="btn btn-icon btn-secondary"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            style={{ width: '36px', height: '36px' }}
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>

          {/* Notification Bell */}
          <button
            className="btn btn-icon btn-secondary"
            onClick={onToggleNotifications}
            style={{ position: 'relative', width: '36px', height: '36px' }}
            title="Notifications"
          >
            <Bell size={16} />
            {notificationCount > 0 && (
              <span style={{
                position: 'absolute', top: '-4px', right: '-4px',
                background: 'var(--danger)', color: '#fff',
                fontSize: '0.65rem', fontWeight: 700,
                width: '18px', height: '18px', borderRadius: '50%',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                animation: 'pulse 2s infinite',
              }}>
                {notificationCount > 9 ? '9+' : notificationCount}
              </span>
            )}
          </button>

          {/* User Avatar Dropdown */}
          <div style={{ position: 'relative' }}>
            <button
              onClick={() => setShowDropdown(!showDropdown)}
              style={{
                width: '36px', height: '36px', borderRadius: '50%',
                background: 'linear-gradient(135deg, var(--primary), var(--secondary))',
                color: '#fff', fontWeight: 700, fontSize: '0.75rem',
                border: '2px solid rgba(255,255,255,0.1)',
                cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                transition: 'var(--transition-smooth)',
              }}
              title={currentUser?.name || 'Profile'}
            >
              {initials}
            </button>

            {showDropdown && (
              <div className="glass" style={{
                position: 'absolute', top: '44px', right: 0,
                minWidth: '200px', borderRadius: 'var(--radius-md)',
                padding: '0.5rem', zIndex: 200,
                animation: 'slideUp 0.2s ease-out',
              }}>
                <div style={{ padding: '0.75rem', borderBottom: '1px solid var(--border-color)', marginBottom: '0.25rem' }}>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{currentUser?.name}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{currentUser?.email}</div>
                </div>
                <button onClick={() => { setShowDropdown(false); onViewProfile(); }} className="dropdown-item">
                  <Settings size={14} /> Profile & Settings
                </button>
                <button onClick={() => { setShowDropdown(false); onViewArchived(); }} className="dropdown-item">
                  <Archive size={14} /> Archived Groups
                </button>
                <button onClick={() => { setShowDropdown(false); onLogout(); }} className="dropdown-item" style={{ color: 'var(--danger)' }}>
                  <LogOut size={14} /> Logout
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </nav>

      {/* PWA Install Guide Modal */}
      {showInstallModal && (
        <div className="modal-overlay" onClick={() => setShowInstallModal(false)}>
          <div className="modal-content glass" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '480px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
              <div style={{ background: 'linear-gradient(135deg, var(--primary), var(--secondary))', width: '40px', height: '40px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}>
                <Download size={20} />
              </div>
              <div>
                <h3 style={{ fontSize: '1.25rem', margin: 0, fontWeight: 700 }}>Install FairSplit App</h3>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: 0 }}>Run FairSplit as a standalone native app</p>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', margin: '1.25rem 0', fontSize: '0.85rem' }}>
              <div className="glass" style={{ padding: '0.75rem 1rem', borderRadius: 'var(--radius-md)' }}>
                <strong style={{ color: 'var(--primary)' }}>🖥️ Chrome / Edge / Brave (Desktop)</strong>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                  Click the <strong>Install</strong> icon on the right side of your browser address bar, or click 3-dots menu &gt; <em>"Install FairSplit..."</em>
                </p>
              </div>

              <div className="glass" style={{ padding: '0.75rem 1rem', borderRadius: 'var(--radius-md)' }}>
                <strong style={{ color: 'var(--success)' }}>📱 Android (Chrome)</strong>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                  Tap the 3 dots menu top-right &gt; select <strong>"Add to Home screen"</strong> or <strong>"Install App"</strong>.
                </p>
              </div>

              <div className="glass" style={{ padding: '0.75rem 1rem', borderRadius: 'var(--radius-md)' }}>
                <strong style={{ color: 'var(--secondary)' }}>🍎 iPhone / iPad (Safari)</strong>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                  Tap the <strong>Share</strong> icon (bottom bar) &gt; select <strong>"Add to Home Screen"</strong>.
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.5rem' }}>
              <button className="btn btn-primary" onClick={() => setShowInstallModal(false)} style={{ padding: '0.5rem 1.25rem' }}>
                Got It
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

