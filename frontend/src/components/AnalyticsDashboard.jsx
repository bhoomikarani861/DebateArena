import React from 'react';
import { TrendingUp, Users, PieChart } from 'lucide-react';

/**
 * Analytics Dashboard (#3) — Monthly trends, per-member breakdown, category charts.
 * All charts are built with pure SVG — no charting libraries.
 */
export default function AnalyticsDashboard({ insights, members }) {
  const { monthlyTrend = [], memberBreakdown = [], categoryBreakdown = [], categoryPerMember = {} } = insights || {};

  const colors = ['#6366f1', '#a855f7', '#10b981', '#f59e0b', '#f43f5e', '#06b6d4', '#ec4899', '#84cc16'];

  if ((!monthlyTrend || monthlyTrend.length === 0) && (!memberBreakdown || memberBreakdown.length === 0)) {
    return (
      <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-muted)' }}>
        <TrendingUp size={40} style={{ opacity: 0.3, marginBottom: '1rem' }} />
        <p>Add some expenses to see analytics.</p>
      </div>
    );
  }

  // --- Monthly Trend Bar Chart ---
  const maxMonthly = Math.max(...monthlyTrend.map(m => m.total), 1);
  
  // --- Member Breakdown ---
  const maxMemberVal = Math.max(...memberBreakdown.map(m => Math.max(m.paid, m.owed)), 1);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Monthly Spending Trend */}
      {monthlyTrend.length > 0 && (
        <div className="glass card">
          <h4 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <TrendingUp size={16} /> Monthly Spending Trend
          </h4>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: '0.5rem', height: '160px', padding: '0 0.5rem' }}>
            {monthlyTrend.map((m, idx) => {
              const heightPct = (m.total / maxMonthly) * 100;
              return (
                <div key={m.month} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.25rem' }}>
                  <span style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                    ₹{m.total >= 1000 ? `${(m.total / 1000).toFixed(1)}k` : m.total.toFixed(0)}
                  </span>
                  <div style={{
                    width: '100%', maxWidth: '48px',
                    height: `${Math.max(heightPct, 4)}%`,
                    background: `linear-gradient(180deg, ${colors[idx % colors.length]} 0%, ${colors[idx % colors.length]}66 100%)`,
                    borderRadius: '6px 6px 2px 2px',
                    transition: 'height 0.4s ease-out',
                    minHeight: '4px',
                  }} />
                  <span style={{ fontSize: '0.6rem', color: 'var(--text-muted)', fontWeight: 500, whiteSpace: 'nowrap' }}>
                    {m.month.slice(5)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Per-Member Paid vs Owed */}
      {memberBreakdown.length > 0 && (
        <div className="glass card">
          <h4 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Users size={16} /> Member Contribution Breakdown
          </h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {memberBreakdown.map((m, idx) => (
              <div key={m.memberId} style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', fontWeight: 600 }}>
                  <span>{m.name}</span>
                  <span style={{ color: 'var(--text-secondary)' }}>
                    Paid: ₹{m.paid.toFixed(0)} | Owed: ₹{m.owed.toFixed(0)}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: '3px', height: '8px' }}>
                  <div style={{
                    height: '100%', borderRadius: '4px',
                    width: `${(m.paid / maxMemberVal) * 100}%`,
                    background: 'var(--success)',
                    transition: 'width 0.4s ease-out',
                    minWidth: m.paid > 0 ? '4px' : '0',
                  }} title={`Paid: ₹${m.paid.toFixed(2)}`} />
                  <div style={{
                    height: '100%', borderRadius: '4px',
                    width: `${(m.owed / maxMemberVal) * 100}%`,
                    background: 'var(--warning)',
                    transition: 'width 0.4s ease-out',
                    minWidth: m.owed > 0 ? '4px' : '0',
                  }} title={`Owed: ₹${m.owed.toFixed(2)}`} />
                </div>
              </div>
            ))}
            <div style={{ display: 'flex', gap: '1rem', marginTop: '0.5rem', fontSize: '0.7rem', color: 'var(--text-muted)' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '2px', background: 'var(--success)' }}></span> Paid
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '2px', background: 'var(--warning)' }}></span> Owed
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Category per Member Heatmap */}
      {Object.keys(categoryPerMember).length > 0 && members && members.length > 0 && (
        <div className="glass card">
          <h4 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <PieChart size={16} /> Category Spending by Member
          </h4>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left', padding: '0.5rem', color: 'var(--text-secondary)', fontWeight: 600, borderBottom: '1px solid var(--border-color)' }}>Member</th>
                  {categoryBreakdown.map(c => (
                    <th key={c.name} style={{ textAlign: 'right', padding: '0.5rem', color: 'var(--text-secondary)', fontWeight: 600, borderBottom: '1px solid var(--border-color)' }}>{c.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {members.map(m => (
                  <tr key={m.id}>
                    <td style={{ padding: '0.5rem', fontWeight: 600, borderBottom: '1px solid rgba(255,255,255,0.03)' }}>{m.name}</td>
                    {categoryBreakdown.map(c => {
                      const val = categoryPerMember[m.id]?.[c.name] || 0;
                      return (
                        <td key={c.name} style={{
                          textAlign: 'right', padding: '0.5rem',
                          borderBottom: '1px solid rgba(255,255,255,0.03)',
                          color: val > 0 ? 'var(--text-primary)' : 'var(--text-muted)',
                          fontWeight: val > 0 ? 600 : 400,
                        }}>
                          {val > 0 ? `₹${val.toFixed(0)}` : '—'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
