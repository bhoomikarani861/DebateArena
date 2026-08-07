import React, { useState, useEffect } from 'react';
import { MessageCircle, Send } from 'lucide-react';
import { fetchExpenseComments, addComment } from '../api';

/**
 * Comment thread for an expense (#10).
 */
export default function CommentThread({ expenseId, currentUser }) {
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState('');
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const loadComments = async () => {
    try {
      const data = await fetchExpenseComments(expenseId);
      setComments(data);
    } catch (err) {
      console.error('Failed to load comments:', err);
    }
  };

  useEffect(() => {
    if (expanded) {
      loadComments();
    }
  }, [expanded, expenseId]);

  const handleSubmit = async () => {
    if (!newComment.trim()) return;
    setLoading(true);
    try {
      await addComment(expenseId, newComment.trim());
      setNewComment('');
      await loadComments();
    } catch (err) {
      alert('Failed to add comment: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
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

  const getInitials = (name) => {
    if (!name) return '?';
    return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
  };

  return (
    <div style={{ marginTop: '0.5rem' }}>
      <button
        onClick={() => setExpanded(!expanded)}
        style={{
          background: 'none', border: 'none', cursor: 'pointer',
          color: 'var(--text-muted)', fontSize: '0.75rem', fontWeight: 600,
          display: 'flex', alignItems: 'center', gap: '0.35rem',
          padding: '0.25rem 0', fontFamily: 'var(--font-family)',
          transition: 'var(--transition-smooth)',
        }}
      >
        <MessageCircle size={12} />
        {comments.length > 0 ? `${comments.length} comment${comments.length > 1 ? 's' : ''}` : 'Comment'}
        <span style={{ fontSize: '0.65rem' }}>{expanded ? '▲' : '▼'}</span>
      </button>

      {expanded && (
        <div style={{
          marginTop: '0.5rem', padding: '0.75rem',
          background: 'rgba(255,255,255,0.02)',
          borderRadius: 'var(--radius-sm)',
          border: '1px solid rgba(255,255,255,0.04)',
        }}>
          {/* Comments List */}
          {comments.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '0.75rem' }}>
              {comments.map(c => (
                <div key={c.id} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
                  <div style={{
                    width: '26px', height: '26px', borderRadius: '50%',
                    background: c.user_id === currentUser?.id
                      ? 'linear-gradient(135deg, var(--primary), var(--secondary))'
                      : 'rgba(255,255,255,0.08)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '0.55rem', fontWeight: 700, color: '#fff', flexShrink: 0,
                  }}>
                    {getInitials(c.user_name)}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
                      <span style={{ fontWeight: 600, fontSize: '0.75rem', color: 'var(--text-primary)' }}>{c.user_name}</span>
                      <span style={{ fontSize: '0.6rem', color: 'var(--text-muted)' }}>{timeAgo(c.created_at)}</span>
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.15rem', lineHeight: 1.4 }}>
                      {c.content}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Add Comment */}
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <input
              type="text"
              className="form-input"
              placeholder="Write a comment..."
              value={newComment}
              onChange={e => setNewComment(e.target.value)}
              onKeyDown={handleKeyDown}
              style={{ flex: 1, padding: '0.5rem 0.75rem', fontSize: '0.8rem' }}
            />
            <button
              onClick={handleSubmit}
              className="btn btn-primary"
              disabled={loading || !newComment.trim()}
              style={{ padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-sm)' }}
            >
              <Send size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
