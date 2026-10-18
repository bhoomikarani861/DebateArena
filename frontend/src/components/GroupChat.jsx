import React, { useState, useEffect, useRef } from 'react';
import { 
  Send, 
  Bot, 
  User, 
  Trash2, 
  Sparkles, 
  HelpCircle, 
  DollarSign, 
  TrendingUp, 
  ShieldAlert, 
  PieChart, 
  Crown, 
  Tag, 
  X,
  MessageSquare
} from 'lucide-react';
import { fetchGroupMessages, sendGroupMessage, deleteGroupMessage } from '../api';

/**
 * In-App Group Communication Hub with FairBot AI Assistant (#16).
 */
export default function GroupChat({ groupId, groupName, currentUser, expenses = [], socket }) {
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [taggedExpenseId, setTaggedExpenseId] = useState('');
  const [showExpensePicker, setShowExpensePicker] = useState(false);
  const [filter, setFilter] = useState('all'); // 'all', 'bot', 'members'
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const messagesEndRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  // Load chat history
  const loadMessages = async () => {
    try {
      const data = await fetchGroupMessages(groupId);
      setMessages(data);
    } catch (err) {
      console.error('Failed to load messages:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMessages();
  }, [groupId]);

  // Real-time socket events
  useEffect(() => {
    if (!socket) return;

    const handleNewMessage = (msg) => {
      if (msg.group_id === groupId) {
        setMessages((prev) => {
          // Avoid duplicate additions
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
      }
    };

    const handleDeletedMessage = ({ messageId }) => {
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
    };

    socket.on('chat:message', handleNewMessage);
    socket.on('chat:deleted', handleDeletedMessage);

    return () => {
      socket.off('chat:message', handleNewMessage);
      socket.off('chat:deleted', handleDeletedMessage);
    };
  }, [socket, groupId]);

  // Auto-scroll on new messages
  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSendMessage = async (textToSend = null, directToBot = false) => {
    const text = textToSend !== null ? textToSend : newMessage;
    if (!text || !text.trim() || sending) return;

    setSending(true);
    try {
      await sendGroupMessage(groupId, {
        content: text.trim(),
        taggedExpenseId: taggedExpenseId || null,
        isDirectBot: directToBot
      });

      if (textToSend === null) {
        setNewMessage('');
        setTaggedExpenseId('');
        setShowExpensePicker(false);
      }
    } catch (err) {
      alert('Failed to send message: ' + err.message);
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const handleDelete = async (msgId) => {
    if (!window.confirm('Delete this message?')) return;
    try {
      await deleteGroupMessage(groupId, msgId);
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
    } catch (err) {
      alert('Failed to delete message: ' + err.message);
    }
  };

  const insertPrompt = (promptText, isDirectBot = true) => {
    handleSendMessage(promptText, isDirectBot);
  };

  const parseUtcDate = (dateStr) => {
    if (!dateStr) return new Date();
    if (typeof dateStr === 'string') {
      let clean = dateStr.trim();
      // If from SQLite "YYYY-MM-DD HH:MM:SS" without Z, treat as UTC
      if (!clean.includes('T') && !clean.endsWith('Z')) {
        clean = clean.replace(' ', 'T') + 'Z';
      } else if (!clean.endsWith('Z') && !clean.includes('+')) {
        clean = clean + 'Z';
      }
      const parsed = new Date(clean);
      if (!isNaN(parsed.getTime())) return parsed;
    }
    return new Date(dateStr);
  };

  const formatTimestamp = (dateStr) => {
    if (!dateStr) return '';
    const d = parseUtcDate(dateStr);
    if (isNaN(d.getTime())) return '';

    const today = new Date();
    const isToday = d.toDateString() === today.toDateString();
    
    // Local 12-hour time (e.g. "6:45 PM")
    const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
    if (isToday) return time;
    return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} • ${time}`;
  };

  const filteredMessages = messages.filter((m) => {
    if (filter === 'bot') return m.is_bot === 1;
    if (filter === 'members') return m.is_bot === 0;
    return true;
  });

  const selectedExpense = expenses.find((e) => e.id === taggedExpenseId);

  // Render formatted markdown-like text for bot messages
  const renderBotContent = (content) => {
    const lines = content.split('\n');
    return lines.map((line, idx) => {
      // Bold headers
      let formatted = line.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
      formatted = formatted.replace(/\*(.*?)\*/g, '<em>$1</em>');

      if (line.trim().startsWith('•') || line.trim().startsWith('-')) {
        return (
          <div key={idx} style={{ paddingLeft: '1rem', marginBottom: '0.2rem' }} dangerouslySetInnerHTML={{ __html: formatted }} />
        );
      }
      if (line.trim() === '') {
        return <div key={idx} style={{ height: '0.4rem' }} />;
      }
      return <div key={idx} dangerouslySetInnerHTML={{ __html: formatted }} />;
    });
  };

  return (
    <div className="glass card" style={{ padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', height: '680px' }}>
      
      {/* Chat Header */}
      <div style={{
        padding: '1rem 1.25rem',
        borderBottom: '1px solid var(--border-color)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '0.75rem',
        background: 'rgba(255, 255, 255, 0.02)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{
            width: '36px',
            height: '36px',
            borderRadius: '50%',
            background: 'linear-gradient(135deg, var(--primary), var(--secondary))',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: 'var(--shadow-glow)'
          }}>
            <MessageSquare size={18} color="#fff" />
          </div>
          <div>
            <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              Group Chat & FairBot
              <span className="badge" style={{ backgroundColor: 'rgba(16, 185, 129, 0.15)', color: 'var(--success)', fontSize: '0.65rem' }}>
                LIVE
              </span>
            </h3>
            <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', margin: 0 }}>
              Communicate with friends or ask <strong style={{ color: 'var(--primary)' }}>@FairBot</strong> anything
            </p>
          </div>
        </div>

        {/* Filter Pills */}
        <div style={{ display: 'flex', gap: '0.35rem', background: 'rgba(0,0,0,0.2)', padding: '0.25rem', borderRadius: 'var(--radius-sm)' }}>
          <button
            onClick={() => setFilter('all')}
            className={`btn-filter ${filter === 'all' ? 'active' : ''}`}
            style={{
              padding: '0.25rem 0.6rem',
              fontSize: '0.7rem',
              borderRadius: '6px',
              border: 'none',
              cursor: 'pointer',
              background: filter === 'all' ? 'var(--primary)' : 'transparent',
              color: filter === 'all' ? '#fff' : 'var(--text-secondary)'
            }}
          >
            All ({messages.length})
          </button>
          <button
            onClick={() => setFilter('members')}
            style={{
              padding: '0.25rem 0.6rem',
              fontSize: '0.7rem',
              borderRadius: '6px',
              border: 'none',
              cursor: 'pointer',
              background: filter === 'members' ? 'var(--primary)' : 'transparent',
              color: filter === 'members' ? '#fff' : 'var(--text-secondary)'
            }}
          >
            Members
          </button>
          <button
            onClick={() => setFilter('bot')}
            style={{
              padding: '0.25rem 0.6rem',
              fontSize: '0.7rem',
              borderRadius: '6px',
              border: 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.25rem',
              background: filter === 'bot' ? 'var(--secondary)' : 'transparent',
              color: filter === 'bot' ? '#fff' : 'var(--text-secondary)'
            }}
          >
            <Bot size={11} /> FairBot
          </button>
        </div>
      </div>

      {/* Quick Action Prompt Chips */}
      <div style={{
        padding: '0.6rem 1rem',
        borderBottom: '1px solid rgba(255,255,255,0.04)',
        display: 'flex',
        alignItems: 'center',
        gap: '0.5rem',
        overflowX: 'auto',
        whiteSpace: 'nowrap',
        background: 'rgba(99, 102, 241, 0.03)'
      }}>
        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
          <Sparkles size={12} color="var(--primary)" /> Ask FairBot:
        </span>
        <button
          onClick={() => insertPrompt('@FairBot who owes what?')}
          style={{
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid var(--border-color)',
            color: 'var(--text-primary)',
            padding: '0.25rem 0.65rem',
            borderRadius: '16px',
            fontSize: '0.725rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
            transition: 'var(--transition-smooth)'
          }}
          className="prompt-chip"
        >
          <DollarSign size={11} color="var(--success)" /> Who owes what?
        </button>
        <button
          onClick={() => insertPrompt('@FairBot trip summary')}
          style={{
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid var(--border-color)',
            color: 'var(--text-primary)',
            padding: '0.25rem 0.65rem',
            borderRadius: '16px',
            fontSize: '0.725rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem'
          }}
          className="prompt-chip"
        >
          <TrendingUp size={11} color="var(--primary)" /> Trip Summary
        </button>
        <button
          onClick={() => insertPrompt('@FairBot category breakdown')}
          style={{
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid var(--border-color)',
            color: 'var(--text-primary)',
            padding: '0.25rem 0.65rem',
            borderRadius: '16px',
            fontSize: '0.725rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem'
          }}
          className="prompt-chip"
        >
          <PieChart size={11} color="var(--secondary)" /> Categories
        </button>
        <button
          onClick={() => insertPrompt('@FairBot check fairness')}
          style={{
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid var(--border-color)',
            color: 'var(--text-primary)',
            padding: '0.25rem 0.65rem',
            borderRadius: '16px',
            fontSize: '0.725rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem'
          }}
          className="prompt-chip"
        >
          <ShieldAlert size={11} color="var(--warning)" /> Check Fairness
        </button>
        <button
          onClick={() => insertPrompt('@FairBot who paid the most?')}
          style={{
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid var(--border-color)',
            color: 'var(--text-primary)',
            padding: '0.25rem 0.65rem',
            borderRadius: '16px',
            fontSize: '0.725rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem'
          }}
          className="prompt-chip"
        >
          <Crown size={11} color="#f59e0b" /> Top Spender
        </button>
        <button
          onClick={() => insertPrompt('@FairBot help')}
          style={{
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid var(--border-color)',
            color: 'var(--text-primary)',
            padding: '0.25rem 0.65rem',
            borderRadius: '16px',
            fontSize: '0.725rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem'
          }}
          className="prompt-chip"
        >
          <HelpCircle size={11} /> Help
        </button>
      </div>

      {/* Messages Scroll Area */}
      <div style={{
        flex: 1,
        overflowY: 'auto',
        padding: '1.25rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
        background: 'rgba(0,0,0,0.15)'
      }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-secondary)' }}>
            Loading group conversations...
          </div>
        ) : filteredMessages.length === 0 ? (
          <div style={{
            textAlign: 'center',
            padding: '3rem 1rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '0.75rem',
            color: 'var(--text-secondary)'
          }}>
            <div style={{
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              background: 'rgba(99, 102, 241, 0.1)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '1px dashed var(--primary)'
            }}>
              <Bot size={28} color="var(--primary)" />
            </div>
            <h4 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>
              No messages yet in {groupName}
            </h4>
            <p style={{ fontSize: '0.825rem', maxWidth: '380px', margin: 0 }}>
              Start the discussion with your group members, or click any prompt above to get automated expense insights from FairBot!
            </p>
          </div>
        ) : (
          filteredMessages.map((msg) => {
            const isMe = msg.user_id === currentUser?.id;
            const isBot = msg.is_bot === 1;

            if (isBot) {
              return (
                <div key={msg.id} style={{ display: 'flex', gap: '0.75rem', maxWidth: '85%', alignSelf: 'flex-start' }}>
                  <div style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    background: 'linear-gradient(135deg, #a855f7, #6366f1)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    boxShadow: '0 0 12px rgba(168, 85, 247, 0.35)'
                  }}>
                    <Bot size={16} color="#fff" />
                  </div>
                  <div style={{
                    background: 'rgba(168, 85, 247, 0.08)',
                    border: '1px solid rgba(168, 85, 247, 0.25)',
                    borderRadius: '4px 14px 14px 14px',
                    padding: '0.85rem 1.1rem',
                    color: 'var(--text-primary)',
                    fontSize: '0.875rem',
                    lineHeight: 1.5,
                    boxShadow: 'var(--shadow-sm)'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.4rem' }}>
                      <span style={{ fontWeight: 700, fontSize: '0.8rem', color: '#c084fc', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                        FairBot <Sparkles size={11} />
                      </span>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                        {formatTimestamp(msg.created_at)}
                      </span>
                    </div>

                    <div style={{ fontSize: '0.85rem', color: '#f1f5f9' }}>
                      {renderBotContent(msg.content)}
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={msg.id}
                style={{
                  display: 'flex',
                  gap: '0.6rem',
                  maxWidth: '75%',
                  alignSelf: isMe ? 'flex-end' : 'flex-start',
                  flexDirection: isMe ? 'row-reverse' : 'row'
                }}
              >
                {/* User Avatar */}
                <div style={{
                  width: '30px',
                  height: '30px',
                  borderRadius: '50%',
                  background: isMe ? 'linear-gradient(135deg, var(--primary), var(--secondary))' : 'rgba(255,255,255,0.08)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  flexShrink: 0,
                  color: '#fff'
                }}>
                  {msg.sender_name?.charAt(0).toUpperCase() || <User size={14} />}
                </div>

                {/* Message Bubble */}
                <div style={{
                  background: isMe
                    ? 'linear-gradient(135deg, rgba(99, 102, 241, 0.25), rgba(79, 70, 229, 0.35))'
                    : 'rgba(255, 255, 255, 0.04)',
                  border: `1px solid ${isMe ? 'rgba(99, 102, 241, 0.4)' : 'var(--border-color)'}`,
                  borderRadius: isMe ? '14px 4px 14px 14px' : '4px 14px 14px 14px',
                  padding: '0.75rem 1rem',
                  color: 'var(--text-primary)',
                  boxShadow: 'var(--shadow-sm)',
                  position: 'relative'
                }}>
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    marginBottom: '0.25rem',
                    justifyContent: isMe ? 'flex-end' : 'flex-start'
                  }}>
                    <span style={{ fontWeight: 600, fontSize: '0.75rem', color: isMe ? 'var(--primary)' : 'var(--text-secondary)' }}>
                      {isMe ? 'You' : msg.sender_name}
                    </span>
                    <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>
                      {formatTimestamp(msg.created_at)}
                    </span>
                    {isMe && (
                      <button
                        onClick={() => handleDelete(msg.id)}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: 'var(--text-muted)',
                          cursor: 'pointer',
                          padding: '0 2px',
                          display: 'flex',
                          alignItems: 'center'
                        }}
                        title="Delete message"
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>

                  {/* Optional Tagged Expense Reference */}
                  {msg.tagged_expense_id && (
                    <div style={{
                      padding: '0.3rem 0.5rem',
                      background: 'rgba(0,0,0,0.25)',
                      borderRadius: '6px',
                      fontSize: '0.725rem',
                      marginBottom: '0.4rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      color: 'var(--text-secondary)'
                    }}>
                      <Tag size={10} color="var(--primary)" />
                      <span>
                        Ref: <strong>{msg.tagged_expense_desc || 'Expense'}</strong> {msg.tagged_expense_amount ? `(₹${parseFloat(msg.tagged_expense_amount).toFixed(2)})` : ''}
                      </span>
                    </div>
                  )}

                  <div style={{ fontSize: '0.875rem', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                    {msg.content}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Selected Tagged Expense Banner */}
      {selectedExpense && (
        <div style={{
          padding: '0.4rem 1rem',
          background: 'rgba(99, 102, 241, 0.1)',
          borderTop: '1px solid var(--border-color)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: '0.75rem',
          color: 'var(--text-primary)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Tag size={12} color="var(--primary)" />
            <span>Referencing: <strong>{selectedExpense.description}</strong> (₹{selectedExpense.amount.toFixed(2)})</span>
          </div>
          <button
            onClick={() => setTaggedExpenseId('')}
            style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Input Area */}
      <div style={{
        padding: '0.85rem 1.25rem',
        borderTop: '1px solid var(--border-color)',
        background: 'rgba(255, 255, 255, 0.02)',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.5rem'
      }}>
        {/* Optional Expense Reference Picker */}
        {showExpensePicker && (
          <div style={{
            padding: '0.5rem',
            background: 'rgba(0,0,0,0.4)',
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--border-color)',
            marginBottom: '0.25rem'
          }}>
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
              Link an expense to this message:
            </div>
            <select
              value={taggedExpenseId}
              onChange={(e) => {
                setTaggedExpenseId(e.target.value);
                setShowExpensePicker(false);
              }}
              style={{
                width: '100%',
                padding: '0.4rem',
                fontSize: '0.8rem',
                background: 'rgba(255,255,255,0.05)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-color)',
                borderRadius: '6px'
              }}
            >
              <option value="">-- No expense attached --</option>
              {expenses.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.date} • {e.description} (₹{e.amount.toFixed(2)})
                </option>
              ))}
            </select>
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          {/* Tag Expense Button */}
          {expenses.length > 0 && (
            <button
              type="button"
              onClick={() => setShowExpensePicker(!showExpensePicker)}
              style={{
                background: taggedExpenseId ? 'rgba(99, 102, 241, 0.2)' : 'rgba(255, 255, 255, 0.05)',
                border: '1px solid var(--border-color)',
                color: taggedExpenseId ? 'var(--primary)' : 'var(--text-secondary)',
                borderRadius: 'var(--radius-sm)',
                padding: '0.55rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'var(--transition-smooth)'
              }}
              title="Reference an expense"
            >
              <Tag size={16} />
            </button>
          )}

          {/* Quick @FairBot insertion button */}
          <button
            type="button"
            onClick={() => {
              if (!newMessage.includes('@FairBot')) {
                setNewMessage((prev) => `@FairBot ${prev}`);
              }
            }}
            style={{
              background: 'rgba(168, 85, 247, 0.12)',
              border: '1px solid rgba(168, 85, 247, 0.3)',
              color: '#c084fc',
              borderRadius: 'var(--radius-sm)',
              padding: '0.45rem 0.65rem',
              fontSize: '0.75rem',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.3rem'
            }}
            title="Mention FairBot"
          >
            <Bot size={13} /> @FairBot
          </button>

          {/* Text Input */}
          <input
            type="text"
            placeholder="Type a message or '@FairBot who owes what?'..."
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={sending}
            style={{
              flex: 1,
              padding: '0.65rem 1rem',
              borderRadius: 'var(--radius-sm)',
              background: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
              fontSize: '0.875rem',
              outline: 'none',
              fontFamily: 'var(--font-family)'
            }}
          />

          {/* Send Button */}
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => handleSendMessage()}
            disabled={sending || !newMessage.trim()}
            style={{
              padding: '0.65rem 1rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              opacity: sending || !newMessage.trim() ? 0.6 : 1
            }}
          >
            <Send size={15} />
            <span>Send</span>
          </button>
        </div>
      </div>

    </div>
  );
}
