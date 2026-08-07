import React from 'react';
import { Bell, Check, CheckCheck, X } from 'lucide-react';
import { markNotificationRead, markAllNotificationsRead } from '../api';

/**
 * Slide-out notification panel (#4).
 */
export default function NotificationPanel({ notifications, unreadCount, onClose, onRefresh }) {
  
  const handleMarkRead = async (id) => {
    try {
      await markNotificationRead(id);
      onRefresh();
    } catch (err) {
      console.error('Failed to mark notification as read:', err);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await markAllNotificationsRead();
      onRefresh();
    } catch (err) {
      console.error('Failed to mark all as read:', err);
    }
  };

  const timeAgo = (dateStr) => {
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    return `${days}d ago`;
  };

  const getIcon = (type) => {
    const iconMap = {
      expense_added: '💰',
      settlement_request: '💸',
      settlement_approved: '✅',
      settlement_rejected: '❌',
      comment_added: '💬',
      reminder: '⏰',
    };
    return iconMap[type] || '🔔';
  };

  return (
    <div className="modal-overlay" onClick={onClose} style={{ justifyContent: 'flex-end', alignItems: 'stretch' }}>
      <div
        className="glass"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: '380px', height: '100vh',
          borderRadius: 0, borderLeft: '1px solid var(--border-color)',
          display: 'flex', flexDirection: 'column',
          animation: 'slideInRight 0.3s ease-out',
        }}
      >
        {/* Header */}
        <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Bell size={18} />
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>Notifications</h3>
            {unreadCount > 0 && (
              <span className="badge badge-info" style={{ fontSize: '0.7rem' }}>{unreadCount} new</span>
            )}
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {unreadCount > 0 && (
              <button onClick={handleMarkAllRead} className="btn btn-secondary" style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem' }}>
                <CheckCheck size={12} /> Mark all read
              </button>
            )}
            <button onClick={onClose} className="btn btn-icon btn-secondary" style={{ width: '30px', height: '30px' }}>
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Notification List */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '0.5rem' }}>
          {(!notifications || notifications.length === 0) ? (
            <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-muted)' }}>
              <Bell size={40} style={{ opacity: 0.3, marginBottom: '1rem' }} />
              <p style={{ fontSize: '0.9rem' }}>No notifications yet</p>
            </div>
          ) : (
            notifications.map(n => (
              <div
                key={n.id}
                onClick={() => !n.is_read && handleMarkRead(n.id)}
                style={{
                  padding: '0.875rem 1rem',
                  borderRadius: 'var(--radius-sm)',
                  marginBottom: '0.25rem',
                  cursor: n.is_read ? 'default' : 'pointer',
                  background: n.is_read ? 'transparent' : 'rgba(99, 102, 241, 0.06)',
                  borderLeft: n.is_read ? '3px solid transparent' : '3px solid var(--primary)',
                  transition: 'var(--transition-smooth)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
                  <span style={{ fontSize: '1.25rem', flexShrink: 0 }}>{getIcon(n.type)}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: n.is_read ? 500 : 600, fontSize: '0.85rem', color: 'var(--text-primary)' }}>
                      {n.title}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.2rem', lineHeight: 1.4 }}>
                      {n.message}
                    </div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
                      {timeAgo(n.created_at)}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
