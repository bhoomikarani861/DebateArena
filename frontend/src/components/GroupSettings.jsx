import React, { useState } from 'react';
import { Settings, Edit3, Trash2, LogOut, Archive, UserPlus, Save } from 'lucide-react';
import { editGroup, deleteGroup, leaveGroup, archiveGroup, addMemberToGroup } from '../api';

/**
 * Group Settings panel (#8).
 */
export default function GroupSettings({ group, currentUser, onGroupUpdated, onGroupDeleted, onGroupLeft }) {
  const [editName, setEditName] = useState(group?.name || '');
  const [editDesc, setEditDesc] = useState(group?.description || '');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberEmail, setNewMemberEmail] = useState('');

  const isCreator = group?.created_by_user_id === currentUser?.id;

  const handleSaveEdit = async () => {
    setSaving(true);
    setMsg('');
    try {
      await editGroup(group.id, { name: editName, description: editDesc });
      setMsg('Group updated!');
      setEditing(false);
      if (onGroupUpdated) onGroupUpdated();
      setTimeout(() => setMsg(''), 3000);
    } catch (err) {
      setMsg(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm(`Are you sure you want to permanently delete "${group.name}"? This cannot be undone.`)) return;
    try {
      await deleteGroup(group.id);
      if (onGroupDeleted) onGroupDeleted();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleLeave = async () => {
    if (!confirm(`Leave "${group.name}"? You can only leave if your balance is ₹0.`)) return;
    try {
      await leaveGroup(group.id);
      if (onGroupLeft) onGroupLeft();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleArchive = async () => {
    const action = group.is_archived ? 'unarchive' : 'archive';
    if (!confirm(`${action.charAt(0).toUpperCase() + action.slice(1)} "${group.name}"?`)) return;
    try {
      await archiveGroup(group.id);
      if (onGroupUpdated) onGroupUpdated();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleAddMember = async () => {
    if (!newMemberName.trim()) {
      alert('Member name is required.');
      return;
    }
    try {
      await addMemberToGroup(group.id, { name: newMemberName.trim(), email: newMemberEmail.trim() || undefined });
      setNewMemberName('');
      setNewMemberEmail('');
      if (onGroupUpdated) onGroupUpdated();
    } catch (err) {
      alert(err.message);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Edit Group */}
      <div className="glass card">
        <h4 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Edit3 size={16} /> Group Details
        </h4>

        {editing ? (
          <>
            <div className="form-group">
              <label className="form-label">Group Name</label>
              <input type="text" className="form-input" value={editName} onChange={e => setEditName(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Description</label>
              <input type="text" className="form-input" value={editDesc} onChange={e => setEditDesc(e.target.value)} />
            </div>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button onClick={handleSaveEdit} className="btn btn-primary" disabled={saving} style={{ flex: 1 }}>
                <Save size={14} /> {saving ? 'Saving...' : 'Save'}
              </button>
              <button onClick={() => setEditing(false)} className="btn btn-secondary" style={{ flex: 1 }}>Cancel</button>
            </div>
          </>
        ) : (
          <>
            <div style={{ marginBottom: '0.75rem' }}>
              <div style={{ fontWeight: 700, fontSize: '1.1rem' }}>{group?.name}</div>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>{group?.description || 'No description'}</div>
            </div>
            <button onClick={() => setEditing(true)} className="btn btn-secondary" style={{ width: '100%' }}>
              <Edit3 size={14} /> Edit Group Info
            </button>
          </>
        )}
        {msg && <div style={{ marginTop: '0.75rem', fontSize: '0.85rem', color: msg.includes('!') ? 'var(--success)' : 'var(--danger)' }}>{msg}</div>}
      </div>

      {/* Add Member */}
      <div className="glass card">
        <h4 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <UserPlus size={16} /> Add Member
        </h4>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'flex-end' }}>
          <div style={{ flex: '1 1 140px' }}>
            <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>Name *</label>
            <input type="text" className="form-input" placeholder="Member name" value={newMemberName} onChange={e => setNewMemberName(e.target.value)} style={{ padding: '0.5rem', fontSize: '0.85rem' }} />
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>Email (optional)</label>
            <input type="email" className="form-input" placeholder="email@example.com" value={newMemberEmail} onChange={e => setNewMemberEmail(e.target.value)} style={{ padding: '0.5rem', fontSize: '0.85rem' }} />
          </div>
          <button onClick={handleAddMember} className="btn btn-primary" style={{ padding: '0.5rem 1rem', fontSize: '0.85rem' }}>
            <UserPlus size={14} /> Add
          </button>
        </div>
      </div>

      {/* Danger Zone */}
      <div className="glass card" style={{ borderColor: 'rgba(244, 63, 94, 0.15)' }}>
        <h4 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '1rem', color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          ⚠️ Danger Zone
        </h4>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <button onClick={handleArchive} className="btn btn-secondary" style={{ width: '100%', justifyContent: 'flex-start' }}>
            <Archive size={14} /> {group?.is_archived ? 'Unarchive Group' : 'Archive Group'}
          </button>
          {!isCreator && (
            <button onClick={handleLeave} className="btn btn-danger-outline" style={{ width: '100%', justifyContent: 'flex-start' }}>
              <LogOut size={14} /> Leave Group
            </button>
          )}
          {isCreator && (
            <button onClick={handleDelete} className="btn btn-danger-outline" style={{ width: '100%', justifyContent: 'flex-start' }}>
              <Trash2 size={14} /> Delete Group Permanently
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
