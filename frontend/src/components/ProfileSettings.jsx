import React, { useState } from 'react';
import { User, Lock, Globe, Save, CheckCircle2 } from 'lucide-react';
import { updateProfile, changePassword } from '../api';

/**
 * Profile & Settings page (#7).
 */
export default function ProfileSettings({ currentUser, onUserUpdate, onBack, currencies }) {
  const [name, setName] = useState(currentUser?.name || '');
  const [preferredCurrency, setPreferredCurrency] = useState(currentUser?.preferred_currency || 'INR');
  const [saving, setSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');

  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdMsg, setPwdMsg] = useState('');
  const [pwdError, setPwdError] = useState('');

  const initials = currentUser?.name
    ? currentUser.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
    : '??';

  const handleProfileSave = async () => {
    setSaving(true);
    setProfileMsg('');
    try {
      const data = await updateProfile({ name, preferred_currency: preferredCurrency });
      onUserUpdate(data.user);
      setProfileMsg('Profile updated successfully!');
      setTimeout(() => setProfileMsg(''), 3000);
    } catch (err) {
      setProfileMsg(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async () => {
    setPwdError('');
    setPwdMsg('');
    if (newPassword !== confirmPassword) {
      setPwdError('New passwords do not match.');
      return;
    }
    if (newPassword.length < 6) {
      setPwdError('Password must be at least 6 characters.');
      return;
    }
    try {
      await changePassword(oldPassword, newPassword);
      setPwdMsg('Password changed successfully!');
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(() => setPwdMsg(''), 3000);
    } catch (err) {
      setPwdError(err.message);
    }
  };

  return (
    <div className="container" style={{ maxWidth: '640px' }}>
      <button onClick={onBack} className="back-link" style={{ cursor: 'pointer', background: 'none', border: 'none', color: 'var(--text-secondary)' }}>
        ← Back to Dashboard
      </button>

      <h2 style={{ fontSize: '1.75rem', fontWeight: 800, marginBottom: '2rem' }}>
        <span className="gradient-text">Profile & Settings</span>
      </h2>

      {/* Profile Section */}
      <div className="glass card" style={{ marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', marginBottom: '1.5rem' }}>
          <div style={{
            width: '64px', height: '64px', borderRadius: '50%',
            background: 'linear-gradient(135deg, var(--primary), var(--secondary))',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: '#fff', fontWeight: 800, fontSize: '1.25rem',
            border: '3px solid rgba(255,255,255,0.1)',
          }}>
            {initials}
          </div>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>{currentUser?.name}</h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', margin: 0 }}>{currentUser?.email}</p>
          </div>
        </div>

        <div className="form-group">
          <label className="form-label"><User size={14} style={{ display: 'inline', marginRight: '0.4rem' }} />Display Name</label>
          <input type="text" className="form-input" value={name} onChange={e => setName(e.target.value)} />
        </div>

        <div className="form-group">
          <label className="form-label"><Globe size={14} style={{ display: 'inline', marginRight: '0.4rem' }} />Preferred Currency</label>
          <select className="form-select" value={preferredCurrency} onChange={e => setPreferredCurrency(e.target.value)}>
            {(currencies || []).map(c => (
              <option key={c.code} value={c.code}>{c.symbol} {c.code} — {c.name}</option>
            ))}
          </select>
        </div>

        {profileMsg && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem', fontSize: '0.85rem', color: profileMsg.includes('success') ? 'var(--success)' : 'var(--danger)' }}>
            <CheckCircle2 size={14} /> {profileMsg}
          </div>
        )}

        <button onClick={handleProfileSave} className="btn btn-primary" disabled={saving} style={{ width: '100%' }}>
          <Save size={16} /> {saving ? 'Saving...' : 'Save Profile'}
        </button>
      </div>

      {/* Password Section */}
      <div className="glass card">
        <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Lock size={16} /> Change Password
        </h3>

        <div className="form-group">
          <label className="form-label">Current Password</label>
          <input type="password" className="form-input" placeholder="••••••••" value={oldPassword} onChange={e => setOldPassword(e.target.value)} />
        </div>

        <div className="form-group">
          <label className="form-label">New Password</label>
          <input type="password" className="form-input" placeholder="Min 6 characters" value={newPassword} onChange={e => setNewPassword(e.target.value)} />
        </div>

        <div className="form-group">
          <label className="form-label">Confirm New Password</label>
          <input type="password" className="form-input" placeholder="Re-enter new password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} />
        </div>

        {pwdError && <div style={{ fontSize: '0.85rem', color: 'var(--danger)', marginBottom: '1rem' }}>{pwdError}</div>}
        {pwdMsg && <div style={{ fontSize: '0.85rem', color: 'var(--success)', marginBottom: '1rem' }}>{pwdMsg}</div>}

        <button onClick={handlePasswordChange} className="btn btn-secondary" style={{ width: '100%' }}>
          <Lock size={16} /> Change Password
        </button>
      </div>
    </div>
  );
}
