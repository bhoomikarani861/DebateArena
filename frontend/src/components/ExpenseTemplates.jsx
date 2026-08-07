import React, { useState, useEffect } from 'react';
import { Zap, Plus, Trash2, Copy } from 'lucide-react';
import { fetchExpenseTemplates, saveExpenseTemplate, deleteExpenseTemplate, useExpenseTemplate } from '../api';

/**
 * Expense templates / Quick-add (#15).
 */
export default function ExpenseTemplates({ groupId, members, onExpenseCreated }) {
  const [templates, setTemplates] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Food');

  const CATEGORIES = ['Food', 'Transport', 'Entertainment', 'Utilities', 'Rent', 'Shopping', 'Health', 'Travel', 'Education', 'Other'];

  const loadTemplates = async () => {
    try {
      const data = await fetchExpenseTemplates(groupId);
      setTemplates(data);
    } catch (err) {
      console.error('Failed to load templates:', err);
    }
  };

  useEffect(() => {
    loadTemplates();
  }, [groupId]);

  const handleCreate = async () => {
    if (!desc.trim() || !amount || parseFloat(amount) <= 0) {
      alert('Please fill in description and a valid amount.');
      return;
    }
    try {
      await saveExpenseTemplate(groupId, {
        description: desc.trim(),
        amount: parseFloat(amount),
        category,
        splitType: 'equal',
      });
      setShowCreate(false);
      setDesc('');
      setAmount('');
      setCategory('Food');
      loadTemplates();
    } catch (err) {
      alert('Failed to save template: ' + err.message);
    }
  };

  const handleUse = async (template) => {
    if (!members || members.length === 0) return;
    const paidByMemberId = members[0]?.id;
    if (!confirm(`Quick-add "${template.description}" for ₹${template.amount.toFixed(2)} (split equally)?`)) return;
    try {
      const today = new Date().toISOString().split('T')[0];
      await useExpenseTemplate(template.id, { paidByMemberId, date: today });
      loadTemplates();
      if (onExpenseCreated) onExpenseCreated();
    } catch (err) {
      alert('Failed to use template: ' + err.message);
    }
  };

  const handleDelete = async (templateId) => {
    if (!confirm('Delete this template?')) return;
    try {
      await deleteExpenseTemplate(templateId);
      loadTemplates();
    } catch (err) {
      alert('Failed to delete template: ' + err.message);
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <h4 style={{ fontSize: '1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem', margin: 0 }}>
          <Zap size={16} /> Quick-Add Templates
        </h4>
        <button onClick={() => setShowCreate(!showCreate)} className="btn btn-secondary" style={{ fontSize: '0.8rem', padding: '0.4rem 0.8rem' }}>
          <Plus size={14} /> New Template
        </button>
      </div>

      {/* Create Template Form */}
      {showCreate && (
        <div className="glass" style={{ padding: '1rem', borderRadius: 'var(--radius-md)', marginBottom: '1rem' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'flex-end' }}>
            <div style={{ flex: '2 1 150px' }}>
              <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>Description</label>
              <input type="text" className="form-input" placeholder="e.g. Weekly Groceries" value={desc} onChange={e => setDesc(e.target.value)} style={{ padding: '0.5rem', fontSize: '0.8rem' }} />
            </div>
            <div style={{ flex: '1 1 80px' }}>
              <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>Amount (₹)</label>
              <input type="number" className="form-input" placeholder="0" value={amount} onChange={e => setAmount(e.target.value)} style={{ padding: '0.5rem', fontSize: '0.8rem' }} />
            </div>
            <div style={{ flex: '1 1 100px' }}>
              <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>Category</label>
              <select className="form-select" value={category} onChange={e => setCategory(e.target.value)} style={{ padding: '0.5rem', fontSize: '0.8rem' }}>
                {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <button onClick={handleCreate} className="btn btn-primary" style={{ padding: '0.5rem 1rem', fontSize: '0.8rem' }}>Save</button>
          </div>
        </div>
      )}

      {/* Template Cards */}
      {templates.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
          <Zap size={32} style={{ opacity: 0.3, marginBottom: '0.75rem' }} />
          <p style={{ fontSize: '0.85rem' }}>No templates yet. Create one to quickly add recurring expenses!</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '0.75rem' }}>
          {templates.map(t => (
            <div key={t.id} className="glass-interactive" style={{ padding: '1rem', borderRadius: 'var(--radius-md)', cursor: 'default' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{t.description}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{t.category}</div>
                </div>
                <span style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--success)' }}>₹{t.amount.toFixed(0)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.5rem' }}>
                <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>Used {t.use_count || 0} times</span>
                <div style={{ display: 'flex', gap: '0.35rem' }}>
                  <button onClick={() => handleUse(t)} className="btn btn-primary" style={{ padding: '0.3rem 0.6rem', fontSize: '0.7rem' }}>
                    <Zap size={10} /> Use
                  </button>
                  <button onClick={() => handleDelete(t.id)} className="btn btn-danger-outline" style={{ padding: '0.3rem 0.5rem', fontSize: '0.7rem' }}>
                    <Trash2 size={10} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
