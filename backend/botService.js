import crypto from 'crypto';
import { simplifyDebts } from './debtSimplifier.js';
import { runFairnessCheck } from './fairnessCheck.js';

/**
 * Checks whether an incoming chat message should trigger FairBot.
 * 
 * @param {string} text - Message content
 * @param {boolean} isExplicit - Flag if user sent via 'Ask FairBot' button
 * @returns {boolean}
 */
export function shouldTriggerBot(text, isExplicit = false) {
  if (isExplicit) return true;
  if (!text || typeof text !== 'string') return false;

  const lower = text.toLowerCase().trim();
  
  // Explicit mention / commands
  if (
    lower.includes('@fairbot') ||
    lower.includes('@bot') ||
    lower.startsWith('/ask') ||
    lower.startsWith('/bot') ||
    lower.startsWith('bot:') ||
    lower.startsWith('fairbot:')
  ) {
    return true;
  }

  // Financial question keywords when phrased directly
  const financeQuestionPatterns = [
    /who owes/i,
    /who paid the most/i,
    /how much did we spend/i,
    /what is our total/i,
    /check fairness/i,
    /any fraud/i,
    /trip summary/i,
    /^split \d+/i,
    /^tip \d+/i
  ];

  return financeQuestionPatterns.some(p => p.test(lower));
}

/**
 * Cleans the bot command/mention tags out of the prompt.
 */
function cleanQuery(text) {
  if (!text) return '';
  return text
    .replace(/@fairbot/gi, '')
    .replace(/@bot/gi, '')
    .replace(/^\/ask\s*/i, '')
    .replace(/^\/bot\s*/i, '')
    .replace(/^bot:\s*/i, '')
    .replace(/^fairbot:\s*/i, '')
    .trim();
}

/**
 * Evaluates quick split math like:
 * "split 1500 between 3"
 * "split 2400 among Alice, Bob, Charlie"
 * "split 1000 with 18% tax between 2"
 */
function handleSplitMath(query) {
  const match = query.match(/split\s+([\d,.]+)(?:\s+(?:with|plus)\s+([\d,.]+)%\s+(?:tax|tip|gst))?(?:\s+(?:between|among|for)\s+(.+))?/i);
  if (!match) return null;

  let baseAmount = parseFloat(match[1].replace(/,/g, ''));
  if (isNaN(baseAmount) || baseAmount <= 0) return null;

  const taxPct = match[2] ? parseFloat(match[2]) : 0;
  if (taxPct > 0) {
    baseAmount += (baseAmount * taxPct) / 100;
  }

  const peopleRaw = match[3] ? match[3].trim() : '2';
  let count = parseInt(peopleRaw, 10);

  let names = [];
  if (isNaN(count)) {
    names = peopleRaw.split(/[,&]| and /i).map(s => s.trim()).filter(Boolean);
    count = names.length;
  }

  if (count <= 0) count = 2;

  const perPerson = baseAmount / count;

  let response = `🧮 **Quick Split Calculation:**\n`;
  if (taxPct > 0) {
    response += `• Total (including ${taxPct}% tax/tip): **₹${baseAmount.toFixed(2)}**\n`;
  } else {
    response += `• Total Amount: **₹${baseAmount.toFixed(2)}**\n`;
  }
  response += `• Split across: **${count} people** ${names.length > 0 ? `(${names.join(', ')})` : ''}\n`;
  response += `• **Each person pays: ₹${perPerson.toFixed(2)}**`;

  return response;
}

/**
 * Generates an intelligent, context-aware answer from FairBot for a group.
 * 
 * @param {object} db - SQLite database connection
 * @param {string} groupId - Group identifier
 * @param {string} userQuery - The message text
 * @param {object} requestingUser - User who asked the question
 * @returns {Promise<string>} Bot reply message
 */
export async function generateBotResponse(db, groupId, userQuery, requestingUser) {
  const clean = cleanQuery(userQuery);
  const q = clean.toLowerCase();

  // Try math split first
  const mathReply = handleSplitMath(clean);
  if (mathReply) return mathReply;

  // Load group context
  const group = await db.get('SELECT * FROM groups WHERE id = ?', [groupId]);
  if (!group) {
    return "I couldn't locate this group's financial records.";
  }

  const members = await db.all('SELECT * FROM members WHERE group_id = ?', [groupId]);
  const expenses = await db.all('SELECT * FROM expenses WHERE group_id = ? ORDER BY date DESC, created_at DESC', [groupId]);
  const splits = await db.all(`
    SELECT es.* 
    FROM expense_splits es
    JOIN expenses e ON es.expense_id = e.id
    WHERE e.group_id = ?
  `, [groupId]);

  const recurringTemplates = await db.all('SELECT * FROM recurring_templates WHERE group_id = ?', [groupId]);
  const settlementHistory = await db.all(`
    SELECT s.*, m1.name AS from_name, m2.name AS to_name
    FROM settlements_history s
    LEFT JOIN members m1 ON s.from_member_id = m1.id
    LEFT JOIN members m2 ON s.to_member_id = m2.id
    WHERE s.group_id = ?
    ORDER BY s.created_at DESC
  `, [groupId]);

  // Compute individual member balances
  const balanceMap = {};
  members.forEach(m => {
    balanceMap[m.id] = { memberId: m.id, name: m.name, paid: 0, owed: 0, balance: 0 };
  });

  expenses.forEach(e => {
    if (balanceMap[e.paid_by_member_id]) {
      balanceMap[e.paid_by_member_id].paid += e.amount;
    }
  });

  splits.forEach(s => {
    if (balanceMap[s.member_id]) {
      balanceMap[s.member_id].owed += s.amount;
    }
  });

  const balances = Object.values(balanceMap).map(m => {
    m.balance = m.paid - m.owed;
    return m;
  });

  // Adjust for approved settlement payments
  settlementHistory.forEach(s => {
    if (s.status === 'approved') {
      const debtor = balances.find(b => b.memberId === s.from_member_id);
      const creditor = balances.find(b => b.memberId === s.to_member_id);
      if (debtor) debtor.balance += s.amount;
      if (creditor) creditor.balance -= s.amount;
    }
  });

  // Clone balances before passing to simplifyDebts (which mutates them)
  const balancesClone = balances.map(b => ({ ...b }));
  const settlements = simplifyDebts(balancesClone);

  // Compute fairness alerts
  const alerts = runFairnessCheck(expenses, members, splits, recurringTemplates, settlementHistory);

  // Compute statistics
  const totalGroupExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);

  // Top payer
  const paidByMember = {};
  members.forEach(m => { paidByMember[m.id] = { name: m.name, paid: 0 }; });
  expenses.forEach(e => {
    if (paidByMember[e.paid_by_member_id]) {
      paidByMember[e.paid_by_member_id].paid += e.amount;
    }
  });

  const memberPayments = Object.values(paidByMember).sort((a, b) => b.paid - a.paid);
  const topPayer = memberPayments.length > 0 ? memberPayments[0] : null;

  // Category totals
  const categoryTotals = {};
  expenses.forEach(e => {
    const cat = e.category || 'Other';
    categoryTotals[cat] = (categoryTotals[cat] || 0) + e.amount;
  });

  // --- INTENT MATCHING ---

  // 1. Help / Capabilities / Greetings
  if (
    q === '' ||
    q === 'hi' ||
    q === 'hello' ||
    q === 'hey' ||
    q.includes('help') ||
    q.includes('what can you do') ||
    q.includes('commands')
  ) {
    return (
      `👋 Hi **${requestingUser?.name || 'there'}**! I'm **FairBot**, your automated group finance assistant.\n\n` +
      `Here's what you can ask me directly in chat:\n` +
      `• 💰 *"Who owes what?"* — See who needs to pay whom\n` +
      `• 📊 *"Trip summary"* — High-level spending & stats\n` +
      `• 🏷️ *"Category breakdown"* — Food, Stay, Travel shares\n` +
      `• 🛡️ *"Fairness check"* — Check for duplicates, overcharges, or payment imbalances\n` +
      `• 👑 *"Who paid the most?"* — Top contributor ranking\n` +
      `• 🧮 *"Split 2400 between 4 with 10% tip"* — Instant split math\n` +
      `• 📢 *"Remind [Name] to pay"* — Friendly payment reminder\n\n` +
      `Just type "@fairbot" followed by your question anytime!`
    );
  }

  // 2. Who owes what / Debts / Settlement Plan
  if (
    q.includes('who owes') ||
    q.includes('settle') ||
    q.includes('debt') ||
    q.includes('balance') ||
    q.includes('who has to pay') ||
    q.includes('pending payment')
  ) {
    if (settlements.length === 0) {
      return (
        `🎉 **Everyone is fully settled up!**\n\n` +
        `All group members have a balanced ledger of ₹0.00. No further transfers are needed right now.`
      );
    }

    let response = `💰 **Recommended Min-Cash-Flow Settlements (${settlements.length}):**\n`;
    settlements.forEach(s => {
      response += `• **${s.fromName || s.from}** ➔ pays **${s.toName || s.to}**: **₹${s.amount.toFixed(2)}**\n`;
    });

    response += `\n📊 **Individual Net Balances:**\n`;
    balances.forEach(b => {
      const isPositive = b.balance > 0.01;
      const isNegative = b.balance < -0.01;
      const tag = isPositive ? '🟢 will receive' : isNegative ? '🔴 needs to pay' : '⚪ settled';
      response += `• **${b.name}**: ${isPositive ? '+' : ''}₹${b.balance.toFixed(2)} (${tag})\n`;
    });

    return response;
  }

  // 3. Trip Summary / Total Spent
  if (
    q.includes('summary') ||
    q.includes('total') ||
    q.includes('how much') ||
    q.includes('cost') ||
    q.includes('overview')
  ) {
    const avgPerPerson = members.length > 0 ? totalGroupExpenses / members.length : 0;
    const highestExp = expenses.length > 0 
      ? [...expenses].sort((a, b) => b.amount - a.amount)[0] 
      : null;

    let response = `📊 **"${group.name}" Financial Summary:**\n`;
    response += `• **Total Spending:** ₹${totalGroupExpenses.toFixed(2)}\n`;
    response += `• **Total Expenses:** ${expenses.length} bills logged\n`;
    response += `• **Group Size:** ${members.length} members\n`;
    response += `• **Average Share per Person:** ₹${avgPerPerson.toFixed(2)}\n`;

    if (highestExp) {
      const payer = members.find(m => m.id === highestExp.paid_by_member_id);
      response += `• **Largest Single Bill:** "${highestExp.description}" (₹${highestExp.amount.toFixed(2)} paid by ${payer?.name || 'Someone'})\n`;
    }

    response += `• **Settlement Status:** ${settlements.length === 0 ? 'Fully Settled ✅' : `${settlements.length} settlement(s) pending ⏳`}\n`;
    response += `• **Active Fairness Alerts:** ${alerts.length === 0 ? 'None (Clean) 🛡️' : `${alerts.length} alert(s) flagged ⚠️`}`;

    return response;
  }

  // 4. Category Breakdown
  if (
    q.includes('category') ||
    q.includes('breakdown') ||
    q.includes('food') ||
    q.includes('travel') ||
    q.includes('stay') ||
    q.includes('hotel') ||
    q.includes('shopping')
  ) {
    if (expenses.length === 0) {
      return `No expenses have been recorded yet in **${group.name}**.`;
    }

    const sortedCats = Object.entries(categoryTotals).sort((a, b) => b[1] - a[1]);
    let response = `🏷️ **Spending Breakdown by Category:**\n`;

    sortedCats.forEach(([cat, amt]) => {
      const pct = totalGroupExpenses > 0 ? Math.round((amt / totalGroupExpenses) * 100) : 0;
      response += `• **${cat}**: ₹${amt.toFixed(2)} (${pct}%)\n`;
    });

    return response;
  }

  // 5. Fairness & Fraud Audit Check
  if (
    q.includes('fair') ||
    q.includes('fraud') ||
    q.includes('alert') ||
    q.includes('anomaly') ||
    q.includes('suspicious') ||
    q.includes('audit')
  ) {
    if (alerts.length === 0) {
      return (
        `🛡️ **Fairness & Fraud Audit: 100% Clean!**\n\n` +
        `✅ No duplicate expense claims detected.\n` +
        `✅ No recurring subscription price gouging.\n` +
        `✅ No zero-contribution free-riding issues.\n` +
        `✅ No payment disputes reported.`
      );
    }

    let response = `⚠️ **Fairness Engine detected ${alerts.length} alert(s):**\n\n`;
    alerts.forEach((alert, idx) => {
      const icon = alert.severity === 'danger' ? '🚨' : alert.severity === 'warning' ? '⚠️' : 'ℹ️';
      response += `${icon} **${alert.title}**\n${alert.message}\n\n`;
    });

    return response.trim();
  }

  // 6. Top Payer / Dominant Contributor
  if (
    q.includes('who paid the most') ||
    q.includes('top payer') ||
    q.includes('top spender') ||
    q.includes('contributor') ||
    q.includes('paid most')
  ) {
    if (!topPayer || topPayer.paid === 0) {
      return "No member has made any expense payments yet.";
    }

    const sharePct = totalGroupExpenses > 0 ? Math.round((topPayer.paid / totalGroupExpenses) * 100) : 0;
    let response = `👑 **Top Contributor:**\n`;
    response += `**${topPayer.name}** has paid **₹${topPayer.paid.toFixed(2)}** (${sharePct}% of all group expenses).\n\n`;

    response += `📋 **All Member Contributions:**\n`;
    memberPayments.forEach((m, idx) => {
      const pct = totalGroupExpenses > 0 ? Math.round((m.paid / totalGroupExpenses) * 100) : 0;
      response += `${idx + 1}. **${m.name}**: ₹${m.paid.toFixed(2)} (${pct}%)\n`;
    });

    return response;
  }

  // 7. Payment Reminder Generator
  if (q.includes('remind') || q.includes('reminder')) {
    // Look for member name in query
    const targetMember = members.find(m => q.includes(m.name.toLowerCase()));
    
    if (targetMember) {
      const pendingOwed = settlements.filter(s => s.fromId === targetMember.id);
      if (pendingOwed.length === 0) {
        return `Good news! **${targetMember.name}** doesn't currently owe any settlements in this group.`;
      }

      const totalOwed = pendingOwed.reduce((sum, s) => sum + s.amount, 0);
      const payees = pendingOwed.map(s => `${s.toName || s.to} (₹${s.amount.toFixed(2)})`).join(', ');

      return (
        `📢 **Friendly Settlement Reminder:**\n\n` +
        `Hey **${targetMember.name}**! Just a gentle nudge from the group: you currently have **₹${totalOwed.toFixed(2)}** in pending settlements to **${payees}**.\n` +
        `Whenever you get a moment, head over to the **Balances & Cash Flow** tab to settle up! 😊`
      );
    } else {
      return (
        `To generate a payment reminder, mention the person's name! Example:\n` +
        `• *"@FairBot remind [Name] to settle up"*`
      );
    }
  }

  // 8. Fallback / Contextual summary
  return (
    `🤖 Here is the current financial pulse of **${group.name}**:\n\n` +
    `• **Total Expenses:** ₹${totalGroupExpenses.toFixed(2)} across ${expenses.length} bills\n` +
    `• **Pending Settlements:** ${settlements.length} transfers needed\n` +
    `• **Fairness Alerts:** ${alerts.length} active\n\n` +
    `Try asking: *"Who owes what?"*, *"Trip summary"*, or *"Fairness check"* for more details!`
  );
}
