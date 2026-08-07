import React from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';

const CATEGORIES = ['All', 'Food', 'Transport', 'Entertainment', 'Utilities', 'Rent', 'Shopping', 'Health', 'Travel', 'Education', 'Other'];

/**
 * Expense search & filter bar (#9).
 */
export default function ExpenseFilters({ filters, onFilterChange, onReset }) {
  const { search = '', category = 'All', dateFrom = '', dateTo = '', minAmount = '', maxAmount = '', sortBy = 'date', sortOrder = 'desc' } = filters;

  const update = (key, value) => {
    onFilterChange({ ...filters, [key]: value });
  };

  const hasActiveFilters = search || category !== 'All' || dateFrom || dateTo || minAmount || maxAmount || sortBy !== 'date' || sortOrder !== 'desc';

  return (
    <div className="glass" style={{ borderRadius: 'var(--radius-md)', padding: '1rem', marginBottom: '1rem' }}>
      {/* Search Bar */}
      <div style={{ position: 'relative', marginBottom: '0.75rem' }}>
        <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
        <input
          type="text"
          className="form-input"
          placeholder="Search expenses..."
          value={search}
          onChange={e => update('search', e.target.value)}
          style={{ paddingLeft: '36px' }}
        />
      </div>

      {/* Filter Row */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'flex-end' }}>
        {/* Category */}
        <div style={{ flex: '1 1 120px' }}>
          <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>Category</label>
          <select className="form-select" value={category} onChange={e => update('category', e.target.value)} style={{ padding: '0.5rem', fontSize: '0.8rem' }}>
            {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>

        {/* Date From */}
        <div style={{ flex: '1 1 120px' }}>
          <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>From</label>
          <input type="date" className="form-input" value={dateFrom} onChange={e => update('dateFrom', e.target.value)} style={{ padding: '0.5rem', fontSize: '0.8rem' }} />
        </div>

        {/* Date To */}
        <div style={{ flex: '1 1 120px' }}>
          <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>To</label>
          <input type="date" className="form-input" value={dateTo} onChange={e => update('dateTo', e.target.value)} style={{ padding: '0.5rem', fontSize: '0.8rem' }} />
        </div>

        {/* Min Amount */}
        <div style={{ flex: '1 1 80px' }}>
          <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>Min ₹</label>
          <input type="number" className="form-input" placeholder="0" value={minAmount} onChange={e => update('minAmount', e.target.value)} style={{ padding: '0.5rem', fontSize: '0.8rem' }} />
        </div>

        {/* Max Amount */}
        <div style={{ flex: '1 1 80px' }}>
          <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>Max ₹</label>
          <input type="number" className="form-input" placeholder="∞" value={maxAmount} onChange={e => update('maxAmount', e.target.value)} style={{ padding: '0.5rem', fontSize: '0.8rem' }} />
        </div>

        {/* Sort */}
        <div style={{ flex: '1 1 100px' }}>
          <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>Sort by</label>
          <select className="form-select" value={sortBy} onChange={e => update('sortBy', e.target.value)} style={{ padding: '0.5rem', fontSize: '0.8rem' }}>
            <option value="date">Date</option>
            <option value="amount">Amount</option>
            <option value="category">Category</option>
          </select>
        </div>

        {/* Sort Order */}
        <div style={{ flex: '0 0 auto' }}>
          <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>&nbsp;</label>
          <button
            className="btn btn-secondary"
            onClick={() => update('sortOrder', sortOrder === 'asc' ? 'desc' : 'asc')}
            style={{ padding: '0.5rem 0.75rem', fontSize: '0.8rem' }}
            title={sortOrder === 'asc' ? 'Ascending' : 'Descending'}
          >
            {sortOrder === 'asc' ? '↑' : '↓'}
          </button>
        </div>

        {/* Reset */}
        {hasActiveFilters && (
          <div style={{ flex: '0 0 auto' }}>
            <label style={{ fontSize: '0.7rem', color: 'transparent', display: 'block', marginBottom: '0.25rem' }}>&nbsp;</label>
            <button className="btn btn-danger-outline" onClick={onReset} style={{ padding: '0.5rem 0.75rem', fontSize: '0.8rem' }}>
              <X size={12} /> Reset
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
