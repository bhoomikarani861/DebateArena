import express from 'express';
import cors from 'cors';
import crypto from 'crypto';
import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import rateLimit from 'express-rate-limit';
import { initDb, getDb } from './database.js';
import { simplifyDebts } from './debtSimplifier.js';
import { runFairnessCheck } from './fairnessCheck.js';
import { convertCurrency, getSupportedCurrencies, getCurrencySymbol } from './currencyService.js';
import { notifyGroupMembers, getUserNotifications, markAsRead, markAllAsRead } from './notificationService.js';
import { sendExpenseNotification, sendSettlementNotification } from './emailService.js';
import { shouldTriggerBot, generateBotResponse } from './botService.js';

const app = express();
const PORT = process.env.PORT || 5000;
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

// Create HTTP server and attach Socket.IO (#14)
const server = http.createServer(app);
const io = new SocketIOServer(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

// Enable CORS and JSON body parser
app.use(cors());
app.use(express.json());

// Rate limiting on auth endpoints (#12)
const authLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 10, // max 10 requests per minute
  message: { error: 'Too many authentication attempts. Please try again in a minute.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);

// Initialize Database on startup
initDb()
  .then(() => {
    console.log('SQLite database initialized successfully.');
  })
  .catch((err) => {
    console.error('Failed to initialize SQLite database:', err);
    process.exit(1);
  });

// --- UTILITY HELPERS ---

// Input sanitization — strip HTML tags (#12)
function sanitize(str) {
  if (typeof str !== 'string') return str;
  return str.replace(/<[^>]*>/g, '').trim();
}

// --- AUTHENTICATION HELPERS & MIDDLEWARE ---

// Secure password hashing using pbkdf2Sync with per-user salt (#12)
function hashPassword(password, salt) {
  return crypto.pbkdf2Sync(password, salt, 10000, 64, 'sha512').toString('hex');
}

function generateSalt() {
  return crypto.randomBytes(16).toString('hex');
}

// Legacy hash for backwards-compatible login of old users
function legacyHashPassword(password) {
  const salt = 'fair-split-salt-12345';
  return crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha512').toString('hex');
}

// Session TTL: 7 days (#12)
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// Middleware to authenticate token from Bearer Authorization header
async function requireAuth(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Bearer <token>
  
  if (!token) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  
  const db = await getDb();
  try {
    const session = await db.get(`
      SELECT s.token, s.expires_at, u.id, u.name, u.email, u.preferred_currency, u.theme
      FROM sessions s
      JOIN users u ON s.user_id = u.id
      WHERE s.token = ?
    `, [token]);
    
    if (!session) {
      return res.status(401).json({ error: 'Session expired or invalid.' });
    }

    // Check session expiry (#12)
    if (session.expires_at && new Date(session.expires_at) < new Date()) {
      await db.run('DELETE FROM sessions WHERE token = ?', [token]);
      return res.status(401).json({ error: 'Session expired. Please log in again.' });
    }
    
    req.user = {
      id: session.id,
      name: session.name,
      email: session.email,
      preferred_currency: session.preferred_currency || 'INR',
      theme: session.theme || 'dark'
    };
    next();
  } catch (err) {
    console.error('Auth middleware error:', err);
    return res.status(500).json({ error: 'Authentication failed.' });
  }
}

// --- WebSocket Connection Handling (#14) ---
io.on('connection', (socket) => {
  // Client joins a group room
  socket.on('join-group', (groupId) => {
    socket.join(`group:${groupId}`);
  });
  
  socket.on('leave-group', (groupId) => {
    socket.leave(`group:${groupId}`);
  });
  
  socket.on('disconnect', () => {
    // cleanup handled automatically
  });
});

// Helper to emit events to a group room
function emitToGroup(groupId, event, data) {
  io.to(`group:${groupId}`).emit(event, data);
}

// --- AUTHENTICATION API ROUTES ---

// Register
app.post('/api/auth/register', async (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email, and password are required.' });
  }
  
  const db = await getDb();
  try {
    const cleanEmail = sanitize(email).toLowerCase().trim();
    const cleanName = sanitize(name).trim();
    
    const existing = await db.get('SELECT id FROM users WHERE email = ?', [cleanEmail]);
    if (existing) {
      return res.status(400).json({ error: 'Email already registered.' });
    }
    
    const userId = crypto.randomUUID();
    const salt = generateSalt();
    const pwdHash = hashPassword(password, salt);
    
    await db.run(
      'INSERT INTO users (id, name, email, password, salt) VALUES (?, ?, ?, ?, ?)',
      [userId, cleanName, cleanEmail, pwdHash, salt]
    );
    
    // Create session token with expiry
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
    await db.run(
      'INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)',
      [token, userId, expiresAt]
    );

    // Link any existing group member placeholders with this email
    await db.run(
      'UPDATE members SET user_id = ?, name = ? WHERE email = ?',
      [userId, cleanName, cleanEmail]
    );
    
    res.status(201).json({
      token,
      user: { id: userId, name: cleanName, email: cleanEmail, preferred_currency: 'INR', theme: 'dark' }
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Failed to register.' });
  }
});

// Login
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }
  
  const db = await getDb();
  try {
    const cleanEmail = sanitize(email).toLowerCase().trim();
    const user = await db.get('SELECT * FROM users WHERE email = ?', [cleanEmail]);
    if (!user) {
      return res.status(400).json({ error: 'Invalid email or password.' });
    }
    
    // Support both new per-user salt and legacy static salt (#12)
    let pwdHash;
    if (user.salt) {
      pwdHash = hashPassword(password, user.salt);
    } else {
      pwdHash = legacyHashPassword(password);
    }
    
    if (user.password !== pwdHash) {
      return res.status(400).json({ error: 'Invalid email or password.' });
    }

    // If user was using legacy hash, upgrade to per-user salt
    if (!user.salt) {
      const newSalt = generateSalt();
      const newHash = hashPassword(password, newSalt);
      await db.run('UPDATE users SET password = ?, salt = ? WHERE id = ?', [newHash, newSalt, user.id]);
    }
    
    // Create session token with expiry
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
    await db.run(
      'INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)',
      [token, user.id, expiresAt]
    );
    
    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        preferred_currency: user.preferred_currency || 'INR',
        theme: user.theme || 'dark'
      }
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Failed to login.' });
  }
});

// Logout
app.post('/api/auth/logout', async (req, res) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.sendStatus(204);
  
  const db = await getDb();
  try {
    await db.run('DELETE FROM sessions WHERE token = ?', [token]);
    res.json({ message: 'Logged out successfully.' });
  } catch (err) {
    console.error('Logout error:', err);
    res.status(500).json({ error: 'Failed to logout.' });
  }
});

// Get Current User Profile
app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// Update User Profile (#7)
app.put('/api/auth/profile', requireAuth, async (req, res) => {
  const { name, preferred_currency, theme } = req.body;
  const db = await getDb();
  
  try {
    const updates = [];
    const params = [];
    
    if (name) {
      updates.push('name = ?');
      params.push(sanitize(name).trim());
    }
    if (preferred_currency) {
      updates.push('preferred_currency = ?');
      params.push(preferred_currency);
    }
    if (theme) {
      updates.push('theme = ?');
      params.push(theme);
    }
    
    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update.' });
    }
    
    params.push(req.user.id);
    await db.run(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);
    
    // Also update member names if name changed
    if (name) {
      await db.run('UPDATE members SET name = ? WHERE user_id = ?', [sanitize(name).trim(), req.user.id]);
    }
    
    const updatedUser = await db.get('SELECT id, name, email, preferred_currency, theme FROM users WHERE id = ?', [req.user.id]);
    res.json({ user: updatedUser });
  } catch (err) {
    console.error('Profile update error:', err);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

// Change Password (#7)
app.put('/api/auth/password', requireAuth, async (req, res) => {
  const { oldPassword, newPassword } = req.body;
  if (!oldPassword || !newPassword) {
    return res.status(400).json({ error: 'Old and new passwords are required.' });
  }
  if (newPassword.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  }
  
  const db = await getDb();
  try {
    const user = await db.get('SELECT password, salt FROM users WHERE id = ?', [req.user.id]);
    
    let oldHash;
    if (user.salt) {
      oldHash = hashPassword(oldPassword, user.salt);
    } else {
      oldHash = legacyHashPassword(oldPassword);
    }
    
    if (user.password !== oldHash) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }
    
    const newSalt = generateSalt();
    const newHash = hashPassword(newPassword, newSalt);
    await db.run('UPDATE users SET password = ?, salt = ? WHERE id = ?', [newHash, newSalt, req.user.id]);
    
    res.json({ message: 'Password changed successfully.' });
  } catch (err) {
    console.error('Password change error:', err);
    res.status(500).json({ error: 'Failed to change password.' });
  }
});

// Search Users by Email or Name
app.get('/api/users/search', requireAuth, async (req, res) => {
  const { q } = req.query;
  if (!q || q.trim().length < 2) {
    return res.json([]);
  }
  
  const db = await getDb();
  try {
    const users = await db.all(
      'SELECT id, name, email FROM users WHERE email LIKE ? OR name LIKE ? LIMIT 5',
      [`%${q.trim()}%`, `%${q.trim()}%`]
    );
    res.json(users);
  } catch (err) {
    console.error('Search users error:', err);
    res.status(500).json({ error: 'Failed to search users.' });
  }
});

// --- CURRENCY API ROUTE (#2) ---
app.get('/api/currencies', (req, res) => {
  res.json(getSupportedCurrencies());
});

// --- NOTIFICATION API ROUTES (#4) ---

app.get('/api/notifications', requireAuth, async (req, res) => {
  try {
    const data = await getUserNotifications(req.user.id);
    res.json(data);
  } catch (err) {
    console.error('Fetch notifications error:', err);
    res.status(500).json({ error: 'Failed to fetch notifications.' });
  }
});

app.put('/api/notifications/:id/read', requireAuth, async (req, res) => {
  try {
    await markAsRead(req.params.id, req.user.id);
    res.json({ message: 'Notification marked as read.' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to mark notification as read.' });
  }
});

app.put('/api/notifications/read-all', requireAuth, async (req, res) => {
  try {
    await markAllAsRead(req.user.id);
    res.json({ message: 'All notifications marked as read.' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to mark all notifications as read.' });
  }
});

// --- GROUP API ROUTES ---

// 1. Create a group with members
app.post('/api/groups', requireAuth, async (req, res) => {
  const { name, description, members } = req.body;
  
  if (!name || !members || !Array.isArray(members) || members.length < 2) {
    return res.status(400).json({ error: 'Group name and at least two members are required.' });
  }

  const db = await getDb();
  
  try {
    await db.run('BEGIN TRANSACTION');
    
    const groupId = crypto.randomUUID();
    await db.run(
      'INSERT INTO groups (id, name, description, created_by_user_id) VALUES (?, ?, ?, ?)',
      [groupId, sanitize(name), sanitize(description) || '', req.user.id]
    );

    // Auto-create creator as first group member
    const creatorMemberId = crypto.randomUUID();
    await db.run(
      'INSERT INTO members (id, group_id, name, user_id, email) VALUES (?, ?, ?, ?, ?)',
      [creatorMemberId, groupId, req.user.name, req.user.id, req.user.email]
    );

    for (const memberObj of members) {
      let mName = '';
      let mEmail = '';
      
      if (typeof memberObj === 'string') {
        const val = memberObj.trim();
        if (val.includes('@')) {
          mEmail = val.toLowerCase();
          mName = val.split('@')[0];
        } else {
          mName = val;
        }
      } else if (memberObj && typeof memberObj === 'object') {
        mName = memberObj.name?.trim() || '';
        mEmail = memberObj.email?.trim() || '';
      }

      if (!mName) continue;
      
      // Prevent adding creator again
      if (mName.toLowerCase() === req.user.name.toLowerCase() || (mEmail && mEmail.toLowerCase() === req.user.email.toLowerCase())) {
        continue;
      }

      let associatedUserId = null;
      if (mEmail) {
        const linkedUser = await db.get('SELECT id, name FROM users WHERE email = ?', [mEmail.toLowerCase()]);
        if (linkedUser) {
          associatedUserId = linkedUser.id;
          mName = linkedUser.name;
        }
      }

      const memberId = crypto.randomUUID();
      await db.run(
        'INSERT INTO members (id, group_id, name, user_id, email) VALUES (?, ?, ?, ?, ?)',
        [memberId, groupId, mName, associatedUserId, mEmail || null]
      );
    }

    await db.run('COMMIT');
    
    const group = await db.get('SELECT * FROM groups WHERE id = ?', [groupId]);
    const groupMembers = await db.all('SELECT * FROM members WHERE group_id = ?', [groupId]);
    
    res.status(201).json({ ...group, members: groupMembers });
  } catch (err) {
    await db.run('ROLLBACK');
    console.error('Error creating group:', err);
    res.status(500).json({ error: 'Failed to create group.' });
  }
});

// 2. Get list of all groups (scoped to user)
app.get('/api/groups', requireAuth, async (req, res) => {
  const db = await getDb();
  const showArchived = req.query.archived === 'true';
  
  try {
    const groups = await db.all(`
      SELECT g.*, 
             (SELECT COUNT(*) FROM members m2 WHERE m2.group_id = g.id) AS member_count,
             COALESCE((SELECT SUM(amount) FROM expenses e WHERE e.group_id = g.id), 0) AS total_expenses
      FROM groups g
      JOIN members m ON m.group_id = g.id
      WHERE m.user_id = ? AND g.is_archived = ?
      ORDER BY g.created_at DESC
    `, [req.user.id, showArchived ? 1 : 0]);
    res.json(groups);
  } catch (err) {
    console.error('Error fetching groups:', err);
    res.status(500).json({ error: 'Failed to retrieve groups.' });
  }
});

// 3. Get single group details (members, expenses, and splits)
app.get('/api/groups/:id', requireAuth, async (req, res) => {
  const { id } = req.params;
  const db = await getDb();
  
  try {
    // Check membership
    const membership = await db.get('SELECT id FROM members WHERE group_id = ? AND user_id = ?', [id, req.user.id]);
    if (!membership) {
      return res.status(403).json({ error: 'Access denied. You are not a member of this group.' });
    }

    const group = await db.get('SELECT * FROM groups WHERE id = ?', [id]);
    if (!group) {
      return res.status(404).json({ error: 'Group not found.' });
    }

    const members = await db.all('SELECT * FROM members WHERE group_id = ?', [id]);
    const expenses = await db.all(`
      SELECT e.*, m.name AS paid_by_name 
      FROM expenses e
      JOIN members m ON e.paid_by_member_id = m.id
      WHERE e.group_id = ?
      ORDER BY e.date DESC, e.created_at DESC
    `, [id]);

    // Fetch all splits for this group's expenses
    const splits = await db.all(`
      SELECT es.* 
      FROM expense_splits es
      JOIN expenses e ON es.expense_id = e.id
      WHERE e.group_id = ?
    `, [id]);

    res.json({
      ...group,
      members,
      expenses,
      splits
    });
  } catch (err) {
    console.error('Error fetching group details:', err);
    res.status(500).json({ error: 'Failed to retrieve group details.' });
  }
});

// Edit Group (#8)
app.put('/api/groups/:id', requireAuth, async (req, res) => {
  const { id } = req.params;
  const { name, description } = req.body;
  const db = await getDb();
  
  try {
    const group = await db.get('SELECT * FROM groups WHERE id = ?', [id]);
    if (!group) {
      return res.status(404).json({ error: 'Group not found.' });
    }
    
    const updates = [];
    const params = [];
    if (name) { updates.push('name = ?'); params.push(sanitize(name)); }
    if (description !== undefined) { updates.push('description = ?'); params.push(sanitize(description)); }
    
    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update.' });
    }
    
    params.push(id);
    await db.run(`UPDATE groups SET ${updates.join(', ')} WHERE id = ?`, params);
    
    const updated = await db.get('SELECT * FROM groups WHERE id = ?', [id]);
    res.json(updated);
  } catch (err) {
    console.error('Error updating group:', err);
    res.status(500).json({ error: 'Failed to update group.' });
  }
});

// Delete Group (#8)
app.delete('/api/groups/:id', requireAuth, async (req, res) => {
  const { id } = req.params;
  const db = await getDb();
  
  try {
    const group = await db.get('SELECT * FROM groups WHERE id = ?', [id]);
    if (!group) {
      return res.status(404).json({ error: 'Group not found.' });
    }
    
    if (group.created_by_user_id !== req.user.id) {
      return res.status(403).json({ error: 'Only the group creator can delete this group.' });
    }
    
    await db.run('DELETE FROM groups WHERE id = ?', [id]);
    res.json({ message: 'Group deleted successfully.' });
  } catch (err) {
    console.error('Error deleting group:', err);
    res.status(500).json({ error: 'Failed to delete group.' });
  }
});

// Leave Group (#8)
app.post('/api/groups/:id/leave', requireAuth, async (req, res) => {
  const { id } = req.params;
  const db = await getDb();
  
  try {
    const member = await db.get('SELECT * FROM members WHERE group_id = ? AND user_id = ?', [id, req.user.id]);
    if (!member) {
      return res.status(404).json({ error: 'You are not a member of this group.' });
    }
    
    // Check if member has outstanding balance
    const expenses = await db.all('SELECT * FROM expenses WHERE group_id = ?', [id]);
    const splits = await db.all(`
      SELECT es.* FROM expense_splits es
      JOIN expenses e ON es.expense_id = e.id
      WHERE e.group_id = ?
    `, [id]);
    
    let paid = 0, owed = 0;
    expenses.forEach(e => { if (e.paid_by_member_id === member.id) paid += e.amount; });
    splits.forEach(s => { if (s.member_id === member.id) owed += s.amount; });
    
    const balance = Math.round((paid - owed) * 100) / 100;
    if (Math.abs(balance) > 0.01) {
      return res.status(400).json({ error: `You cannot leave this group because you have an outstanding balance of ₹${balance.toFixed(2)}. Please settle up first.` });
    }
    
    await db.run('DELETE FROM members WHERE id = ?', [member.id]);
    
    const logId = crypto.randomUUID();
    await db.run(
      'INSERT INTO activity_logs (id, group_id, action_type, description) VALUES (?, ?, ?, ?)',
      [logId, id, 'member_left', `${req.user.name} left the group.`]
    );
    
    res.json({ message: 'You have left the group.' });
  } catch (err) {
    console.error('Error leaving group:', err);
    res.status(500).json({ error: 'Failed to leave group.' });
  }
});

// Archive/Unarchive Group (#8)
app.put('/api/groups/:id/archive', requireAuth, async (req, res) => {
  const { id } = req.params;
  const db = await getDb();
  
  try {
    const group = await db.get('SELECT * FROM groups WHERE id = ?', [id]);
    if (!group) {
      return res.status(404).json({ error: 'Group not found.' });
    }
    
    const newStatus = group.is_archived ? 0 : 1;
    await db.run('UPDATE groups SET is_archived = ? WHERE id = ?', [newStatus, id]);
    
    res.json({ message: newStatus ? 'Group archived.' : 'Group unarchived.', is_archived: newStatus });
  } catch (err) {
    console.error('Error archiving group:', err);
    res.status(500).json({ error: 'Failed to archive group.' });
  }
});

// Add Member to Existing Group (#8)
app.post('/api/groups/:id/members', requireAuth, async (req, res) => {
  const { id } = req.params;
  const { name, email } = req.body;
  
  if (!name) {
    return res.status(400).json({ error: 'Member name is required.' });
  }
  
  const db = await getDb();
  
  try {
    const group = await db.get('SELECT id FROM groups WHERE id = ?', [id]);
    if (!group) {
      return res.status(404).json({ error: 'Group not found.' });
    }
    
    let associatedUserId = null;
    let memberName = sanitize(name).trim();
    const memberEmail = email ? sanitize(email).toLowerCase().trim() : null;
    
    if (memberEmail) {
      // Check for existing member with same email
      const existingMember = await db.get('SELECT id FROM members WHERE group_id = ? AND email = ?', [id, memberEmail]);
      if (existingMember) {
        return res.status(400).json({ error: 'A member with this email already exists in the group.' });
      }
      
      const linkedUser = await db.get('SELECT id, name FROM users WHERE email = ?', [memberEmail]);
      if (linkedUser) {
        associatedUserId = linkedUser.id;
        memberName = linkedUser.name;
      }
    }
    
    const memberId = crypto.randomUUID();
    await db.run(
      'INSERT INTO members (id, group_id, name, user_id, email) VALUES (?, ?, ?, ?, ?)',
      [memberId, id, memberName, associatedUserId, memberEmail]
    );
    
    const logId = crypto.randomUUID();
    await db.run(
      'INSERT INTO activity_logs (id, group_id, action_type, description) VALUES (?, ?, ?, ?)',
      [logId, id, 'add_member', `${req.user.name} added ${memberName} to the group.`]
    );
    
    const member = await db.get('SELECT * FROM members WHERE id = ?', [memberId]);
    res.status(201).json(member);
  } catch (err) {
    console.error('Error adding member:', err);
    res.status(500).json({ error: 'Failed to add member.' });
  }
});

// --- EXPENSE API ROUTES ---

// 4. Add an expense to a group
app.post('/api/groups/:id/expenses', requireAuth, async (req, res) => {
  const groupId = req.params.id;
  const { paidByMemberId, amount, description, category, splitType, date, splits, currency } = req.body;

  if (!paidByMemberId || !amount || !description || !category || !splitType || !date || !splits || !Array.isArray(splits)) {
    return res.status(400).json({ error: 'Missing required expense fields.' });
  }

  const db = await getDb();
  const expCurrency = currency || 'INR';

  try {
    // Verify group exists
    const group = await db.get('SELECT id, name FROM groups WHERE id = ?', [groupId]);
    if (!group) {
      return res.status(404).json({ error: 'Group not found.' });
    }

    // Convert amount to INR if different currency (#2)
    let amountInBase = parseFloat(amount);
    let originalAmount = null;
    if (expCurrency !== 'INR') {
      originalAmount = amountInBase;
      amountInBase = convertCurrency(amountInBase, expCurrency, 'INR');
    }

    await db.run('BEGIN TRANSACTION');

    const expenseId = crypto.randomUUID();
    await db.run(
      `INSERT INTO expenses (id, group_id, paid_by_member_id, amount, description, category, split_type, date, currency, original_amount)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [expenseId, groupId, paidByMemberId, amountInBase, sanitize(description), sanitize(category), splitType, date, expCurrency, originalAmount]
    );

    // Insert expense splits (convert if needed)
    for (const split of splits) {
      const splitId = crypto.randomUUID();
      let splitAmount = parseFloat(split.amount);
      if (expCurrency !== 'INR') {
        splitAmount = convertCurrency(splitAmount, expCurrency, 'INR');
      }
      await db.run(
        `INSERT INTO expense_splits (id, expense_id, member_id, amount)
         VALUES (?, ?, ?, ?)`,
        [splitId, expenseId, split.memberId, splitAmount]
      );
    }

    // Fetch payer name to log activity
    const payer = await db.get('SELECT name FROM members WHERE id = ?', [paidByMemberId]);
    const symbol = getCurrencySymbol(expCurrency);
    const logId = crypto.randomUUID();
    await db.run(
      'INSERT INTO activity_logs (id, group_id, action_type, description) VALUES (?, ?, ?, ?)',
      [logId, groupId, 'create_expense', `${payer ? payer.name : 'Someone'} added expense "${sanitize(description)}" of ${symbol}${parseFloat(amount).toFixed(2)}${expCurrency !== 'INR' ? ` (≈₹${amountInBase.toFixed(2)})` : ''}.`]
    );

    await db.run('COMMIT');

    // Notify group members (#4)
    await notifyGroupMembers(groupId, req.user.id, 'expense_added', 'New Expense Added',
      `${payer ? payer.name : 'Someone'} added "${sanitize(description)}" of ${symbol}${parseFloat(amount).toFixed(2)} in ${group.name}.`
    );

    // Send email notifications (#5)
    const groupMembersWithEmail = await db.all(
      'SELECT DISTINCT u.email, u.name FROM members m JOIN users u ON m.user_id = u.id WHERE m.group_id = ? AND m.user_id != ?',
      [groupId, req.user.id]
    );
    for (const m of groupMembersWithEmail) {
      if (m.email) {
        sendExpenseNotification(m.email, payer?.name || 'Someone', amount, sanitize(description), group.name);
      }
    }

    // Emit real-time event (#14)
    emitToGroup(groupId, 'expense:created', { expenseId, groupId });

    res.status(201).json({ id: expenseId, message: 'Expense added successfully.' });
  } catch (err) {
    await db.run('ROLLBACK');
    console.error('Error adding expense:', err);
    res.status(500).json({ error: 'Failed to add expense.' });
  }
});

// Filtered/Sorted Expenses (#9)
app.get('/api/groups/:id/expenses', requireAuth, async (req, res) => {
  const groupId = req.params.id;
  const { search, category, dateFrom, dateTo, minAmount, maxAmount, sortBy, sortOrder } = req.query;
  const db = await getDb();
  
  try {
    let query = `
      SELECT e.*, m.name AS paid_by_name 
      FROM expenses e
      JOIN members m ON e.paid_by_member_id = m.id
      WHERE e.group_id = ?
    `;
    const params = [groupId];
    
    if (search) {
      query += ' AND e.description LIKE ?';
      params.push(`%${search}%`);
    }
    if (category && category !== 'All') {
      query += ' AND e.category = ?';
      params.push(category);
    }
    if (dateFrom) {
      query += ' AND e.date >= ?';
      params.push(dateFrom);
    }
    if (dateTo) {
      query += ' AND e.date <= ?';
      params.push(dateTo);
    }
    if (minAmount) {
      query += ' AND e.amount >= ?';
      params.push(parseFloat(minAmount));
    }
    if (maxAmount) {
      query += ' AND e.amount <= ?';
      params.push(parseFloat(maxAmount));
    }
    
    // Sorting
    const validSorts = ['date', 'amount', 'category', 'description'];
    const sortField = validSorts.includes(sortBy) ? `e.${sortBy}` : 'e.date';
    const order = sortOrder === 'asc' ? 'ASC' : 'DESC';
    query += ` ORDER BY ${sortField} ${order}, e.created_at DESC`;
    
    const expenses = await db.all(query, params);
    res.json(expenses);
  } catch (err) {
    console.error('Error fetching filtered expenses:', err);
    res.status(500).json({ error: 'Failed to fetch expenses.' });
  }
});

// 5. Delete an expense (with Activity Logging)
app.delete('/api/expenses/:id', requireAuth, async (req, res) => {
  const { id } = req.params;
  const db = await getDb();
  
  try {
    const expense = await db.get('SELECT description, amount, group_id FROM expenses WHERE id = ?', [id]);
    if (!expense) {
      return res.status(404).json({ error: 'Expense not found.' });
    }

    await db.run('BEGIN TRANSACTION');
    
    await db.run('DELETE FROM expenses WHERE id = ?', [id]);
    
    // Log deletion activity
    const logId = crypto.randomUUID();
    await db.run(
      'INSERT INTO activity_logs (id, group_id, action_type, description) VALUES (?, ?, ?, ?)',
      [logId, expense.group_id, 'delete_expense', `Expense "${expense.description}" of ₹${expense.amount.toFixed(2)} was deleted.`]
    );
    
    await db.run('COMMIT');

    // Emit real-time event (#14)
    emitToGroup(expense.group_id, 'expense:deleted', { expenseId: id, groupId: expense.group_id });

    res.json({ message: 'Expense deleted successfully.' });
  } catch (err) {
    await db.run('ROLLBACK');
    console.error('Error deleting expense:', err);
    res.status(500).json({ error: 'Failed to delete expense.' });
  }
});

// --- COMMENT API ROUTES (#10) ---

app.get('/api/expenses/:id/comments', requireAuth, async (req, res) => {
  const { id } = req.params;
  const db = await getDb();
  
  try {
    const comments = await db.all(
      'SELECT * FROM comments WHERE expense_id = ? ORDER BY created_at ASC',
      [id]
    );
    res.json(comments);
  } catch (err) {
    console.error('Error fetching comments:', err);
    res.status(500).json({ error: 'Failed to fetch comments.' });
  }
});

app.post('/api/expenses/:id/comments', requireAuth, async (req, res) => {
  const { id } = req.params;
  const { content } = req.body;
  
  if (!content || !content.trim()) {
    return res.status(400).json({ error: 'Comment content is required.' });
  }
  
  const db = await getDb();
  
  try {
    const expense = await db.get('SELECT group_id, description FROM expenses WHERE id = ?', [id]);
    if (!expense) {
      return res.status(404).json({ error: 'Expense not found.' });
    }
    
    const commentId = crypto.randomUUID();
    await db.run(
      'INSERT INTO comments (id, expense_id, user_id, user_name, content) VALUES (?, ?, ?, ?, ?)',
      [commentId, id, req.user.id, req.user.name, sanitize(content).trim()]
    );
    
    const comment = await db.get('SELECT * FROM comments WHERE id = ?', [commentId]);

    // Notify group members
    await notifyGroupMembers(expense.group_id, req.user.id, 'comment_added', 'New Comment',
      `${req.user.name} commented on "${expense.description}": "${sanitize(content).trim().substring(0, 80)}"`
    );

    // Emit real-time event (#14)
    emitToGroup(expense.group_id, 'comment:added', { expenseId: id, comment });

    res.status(201).json(comment);
  } catch (err) {
    console.error('Error adding comment:', err);
    res.status(500).json({ error: 'Failed to add comment.' });
  }
});

// --- SETTLEMENT API ROUTES ---

// 6. Calculate balances and debt simplification
app.get('/api/groups/:id/settlements', requireAuth, async (req, res) => {
  const groupId = req.params.id;
  const db = await getDb();
  
  try {
    const members = await db.all('SELECT * FROM members WHERE group_id = ?', [groupId]);
    if (members.length === 0) {
      return res.status(404).json({ error: 'Group or members not found.' });
    }

    const expenses = await db.all('SELECT * FROM expenses WHERE group_id = ?', [groupId]);
    const splits = await db.all(`
      SELECT es.* 
      FROM expense_splits es
      JOIN expenses e ON es.expense_id = e.id
      WHERE e.group_id = ?
    `, [groupId]);

    // Calculate paid and owed per member
    const balanceMap = {};
    members.forEach(m => {
      balanceMap[m.id] = {
        memberId: m.id,
        name: m.name,
        paid: 0,
        owed: 0,
        balance: 0
      };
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

    // Net balance = paid - owed
    const balances = Object.values(balanceMap).map(m => {
      m.balance = m.paid - m.owed;
      return m;
    });

    // Deduct/Add recorded settlements (only count approved settlements)
    const settlementsHistory = await db.all("SELECT * FROM settlements_history WHERE group_id = ? AND status = 'approved'", [groupId]);
    settlementsHistory.forEach(s => {
      const debtor = balances.find(b => b.memberId === s.from_member_id);
      const creditor = balances.find(b => b.memberId === s.to_member_id);
      if (debtor) {
        debtor.balance += s.amount;
      }
      if (creditor) {
        creditor.balance -= s.amount;
      }
    });

    // Run the debt-simplification algorithm on the remaining balances
    const settlements = simplifyDebts(balances);

    res.json({
      balances,
      settlements
    });
  } catch (err) {
    console.error('Error calculating settlements:', err);
    res.status(500).json({ error: 'Failed to calculate settlements.' });
  }
});

// 7. Get fairness check insights and analytics for group
app.get('/api/groups/:id/insights', requireAuth, async (req, res) => {
  const groupId = req.params.id;
  const db = await getDb();
  
  try {
    const members = await db.all('SELECT * FROM members WHERE group_id = ?', [groupId]);
    const expenses = await db.all('SELECT * FROM expenses WHERE group_id = ?', [groupId]);
    const splits = await db.all(`
      SELECT es.* 
      FROM expense_splits es
      JOIN expenses e ON es.expense_id = e.id
      WHERE e.group_id = ?
    `, [groupId]);

    const recurringTemplates = await db.all('SELECT * FROM recurring_templates WHERE group_id = ?', [groupId]);

    const settlementsHistory = await db.all(`
      SELECT s.*, f.name AS from_name, t.name AS to_name
      FROM settlements_history s
      JOIN members f ON s.from_member_id = f.id
      JOIN members t ON s.to_member_id = t.id
      WHERE s.group_id = ?
    `, [groupId]);

    // Run alerts check
    const alerts = runFairnessCheck(expenses, members, splits, recurringTemplates, settlementsHistory);

    // Calculate Category Distribution for charts
    const categoryTotals = {};
    expenses.forEach(e => {
      categoryTotals[e.category] = (categoryTotals[e.category] || 0) + e.amount;
    });

    const categoryBreakdown = Object.entries(categoryTotals).map(([name, value]) => ({
      name,
      value: Math.round(value * 100) / 100
    }));

    // Analytics data (#3) — Monthly spending trends
    const monthlySpending = {};
    expenses.forEach(e => {
      const month = e.date ? e.date.substring(0, 7) : 'Unknown';
      monthlySpending[month] = (monthlySpending[month] || 0) + e.amount;
    });
    const monthlyTrend = Object.entries(monthlySpending)
      .map(([month, total]) => ({ month, total: Math.round(total * 100) / 100 }))
      .sort((a, b) => a.month.localeCompare(b.month));

    // Per-member spending breakdown (#3)
    const memberStats = {};
    members.forEach(m => {
      memberStats[m.id] = { memberId: m.id, name: m.name, paid: 0, owed: 0 };
    });
    expenses.forEach(e => {
      if (memberStats[e.paid_by_member_id]) {
        memberStats[e.paid_by_member_id].paid += e.amount;
      }
    });
    splits.forEach(s => {
      if (memberStats[s.member_id]) {
        memberStats[s.member_id].owed += s.amount;
      }
    });
    const memberBreakdown = Object.values(memberStats).map(m => ({
      ...m,
      paid: Math.round(m.paid * 100) / 100,
      owed: Math.round(m.owed * 100) / 100,
    }));

    // Category per member (#3)
    const categoryPerMember = {};
    expenses.forEach(e => {
      const payerId = e.paid_by_member_id;
      if (!categoryPerMember[payerId]) categoryPerMember[payerId] = {};
      categoryPerMember[payerId][e.category] = (categoryPerMember[payerId][e.category] || 0) + e.amount;
    });

    res.json({
      alerts,
      categoryBreakdown,
      monthlyTrend,
      memberBreakdown,
      categoryPerMember,
    });
  } catch (err) {
    console.error('Error generating insights:', err);
    res.status(500).json({ error: 'Failed to generate insights.' });
  }
});

// 8. Record a Settlement Payment
app.post('/api/groups/:id/settlements', requireAuth, async (req, res) => {
  const groupId = req.params.id;
  const { fromMemberId, toMemberId, amount, date } = req.body;

  if (!fromMemberId || !toMemberId || !amount || !date) {
    return res.status(400).json({ error: 'Missing settlement fields.' });
  }

  const db = await getDb();

  try {
    const group = await db.get('SELECT name FROM groups WHERE id = ?', [groupId]);

    await db.run('BEGIN TRANSACTION');

    const settlementId = crypto.randomUUID();
    await db.run(
      `INSERT INTO settlements_history (id, group_id, from_member_id, to_member_id, amount, date, status)
       VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
      [settlementId, groupId, fromMemberId, toMemberId, amount, date]
    );

    const debtor = await db.get('SELECT name FROM members WHERE id = ?', [fromMemberId]);
    const creditor = await db.get('SELECT name FROM members WHERE id = ?', [toMemberId]);
    
    const logId = crypto.randomUUID();
    await db.run(
      'INSERT INTO activity_logs (id, group_id, action_type, description) VALUES (?, ?, ?, ?)',
      [logId, groupId, 'record_payment', `${debtor ? debtor.name : 'Someone'} declared a payment of ₹${parseFloat(amount).toFixed(2)} to ${creditor ? creditor.name : 'someone'} (pending confirmation).`]
    );

    await db.run('COMMIT');

    // Notifications (#4)
    await notifyGroupMembers(groupId, req.user.id, 'settlement_request', 'Payment Recorded',
      `${debtor?.name || 'Someone'} declared a payment of ₹${parseFloat(amount).toFixed(2)} to ${creditor?.name || 'someone'} in ${group?.name || 'a group'}.`
    );

    // Email (#5)
    const creditorMember = await db.get('SELECT m.user_id, u.email FROM members m JOIN users u ON m.user_id = u.id WHERE m.id = ?', [toMemberId]);
    if (creditorMember?.email) {
      sendSettlementNotification(creditorMember.email, debtor?.name || 'Someone', amount, group?.name || 'a group', 'requested');
    }

    // WebSocket (#14)
    emitToGroup(groupId, 'settlement:recorded', { settlementId, groupId });

    res.status(201).json({ id: settlementId, message: 'Settlement payment recorded successfully.' });
  } catch (err) {
    await db.run('ROLLBACK');
    console.error('Error recording settlement:', err);
    res.status(500).json({ error: 'Failed to record settlement.' });
  }
});

// Approve Settlement
app.post('/api/settlements/:id/approve', requireAuth, async (req, res) => {
  const { id } = req.params;
  const db = await getDb();
  
  try {
    const settlement = await db.get('SELECT * FROM settlements_history WHERE id = ?', [id]);
    if (!settlement) {
      return res.status(404).json({ error: 'Settlement not found.' });
    }

    const recipientMember = await db.get('SELECT * FROM members WHERE id = ?', [settlement.to_member_id]);
    if (!recipientMember || recipientMember.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Access denied. Only the recipient of the payment can confirm/approve this payment.' });
    }

    await db.run('BEGIN TRANSACTION');
    
    await db.run(
      "UPDATE settlements_history SET status = 'approved' WHERE id = ?",
      [id]
    );
    
    const debtor = await db.get('SELECT name FROM members WHERE id = ?', [settlement.from_member_id]);
    const creditor = await db.get('SELECT name FROM members WHERE id = ?', [settlement.to_member_id]);
    
    const logId = crypto.randomUUID();
    await db.run(
      'INSERT INTO activity_logs (id, group_id, action_type, description) VALUES (?, ?, ?, ?)',
      [logId, settlement.group_id, 'approve_payment', `${creditor ? creditor.name : 'Someone'} confirmed receiving payment of ₹${parseFloat(settlement.amount).toFixed(2)} from ${debtor ? debtor.name : 'Someone'}.`]
    );

    await db.run('COMMIT');

    // Notifications (#4)
    await notifyGroupMembers(settlement.group_id, req.user.id, 'settlement_approved', 'Payment Confirmed',
      `${creditor?.name || 'Someone'} confirmed receiving ₹${parseFloat(settlement.amount).toFixed(2)} from ${debtor?.name || 'someone'}.`
    );

    // WebSocket (#14)
    emitToGroup(settlement.group_id, 'settlement:approved', { settlementId: id, groupId: settlement.group_id });

    res.json({ message: 'Settlement payment approved successfully.' });
  } catch (err) {
    await db.run('ROLLBACK');
    console.error('Error approving settlement:', err);
    res.status(500).json({ error: 'Failed to approve settlement.' });
  }
});

// Reject Settlement
app.post('/api/settlements/:id/reject', requireAuth, async (req, res) => {
  const { id } = req.params;
  const db = await getDb();
  
  try {
    const settlement = await db.get('SELECT * FROM settlements_history WHERE id = ?', [id]);
    if (!settlement) {
      return res.status(404).json({ error: 'Settlement not found.' });
    }

    const recipientMember = await db.get('SELECT * FROM members WHERE id = ?', [settlement.to_member_id]);
    if (!recipientMember || recipientMember.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Access denied. Only the recipient of the payment can decline/reject this payment.' });
    }

    await db.run('BEGIN TRANSACTION');
    
    await db.run(
      "UPDATE settlements_history SET status = 'disputed' WHERE id = ?",
      [id]
    );
    
    const debtor = await db.get('SELECT name FROM members WHERE id = ?', [settlement.from_member_id]);
    const creditor = await db.get('SELECT name FROM members WHERE id = ?', [settlement.to_member_id]);
    
    const logId = crypto.randomUUID();
    await db.run(
      'INSERT INTO activity_logs (id, group_id, action_type, description) VALUES (?, ?, ?, ?)',
      [logId, settlement.group_id, 'reject_payment', `${creditor ? creditor.name : 'Someone'} rejected/disputed the payment claim of ₹${parseFloat(settlement.amount).toFixed(2)} from ${debtor ? debtor.name : 'Someone'}.`]
    );

    await db.run('COMMIT');

    // Notifications (#4)
    await notifyGroupMembers(settlement.group_id, req.user.id, 'settlement_rejected', 'Payment Disputed',
      `${creditor?.name || 'Someone'} disputed the payment of ₹${parseFloat(settlement.amount).toFixed(2)} from ${debtor?.name || 'someone'}.`
    );

    // WebSocket (#14)
    emitToGroup(settlement.group_id, 'settlement:rejected', { settlementId: id, groupId: settlement.group_id });

    res.json({ message: 'Settlement payment rejected/disputed successfully.' });
  } catch (err) {
    await db.run('ROLLBACK');
    console.error('Error rejecting settlement:', err);
    res.status(500).json({ error: 'Failed to reject settlement.' });
  }
});

// Get Settlements History
app.get('/api/groups/:id/settlements/history', requireAuth, async (req, res) => {
  const groupId = req.params.id;
  const db = await getDb();
  
  try {
    const history = await db.all(`
      SELECT s.*, f.name AS from_name, t.name AS to_name
      FROM settlements_history s
      JOIN members f ON s.from_member_id = f.id
      JOIN members t ON s.to_member_id = t.id
      WHERE s.group_id = ?
      ORDER BY s.created_at DESC
    `, [groupId]);
    res.json(history);
  } catch (err) {
    console.error('Error fetching settlements history:', err);
    res.status(500).json({ error: 'Failed to retrieve settlements history.' });
  }
});

// Delete Settlement
app.delete('/api/settlements/:id', requireAuth, async (req, res) => {
  const { id } = req.params;
  const db = await getDb();
  
  try {
    const settlement = await db.get('SELECT * FROM settlements_history WHERE id = ?', [id]);
    if (!settlement) {
      return res.status(404).json({ error: 'Settlement not found.' });
    }

    await db.run('BEGIN TRANSACTION');
    
    await db.run('DELETE FROM settlements_history WHERE id = ?', [id]);
    
    const debtor = await db.get('SELECT name FROM members WHERE id = ?', [settlement.from_member_id]);
    const creditor = await db.get('SELECT name FROM members WHERE id = ?', [settlement.to_member_id]);
    
    const logId = crypto.randomUUID();
    await db.run(
      'INSERT INTO activity_logs (id, group_id, action_type, description) VALUES (?, ?, ?, ?)',
      [logId, settlement.group_id, 'delete_payment', `Recorded payment of ₹${parseFloat(settlement.amount).toFixed(2)} from ${debtor ? debtor.name : 'Someone'} to ${creditor ? creditor.name : 'Someone'} was undone.`]
    );

    await db.run('COMMIT');
    res.json({ message: 'Settlement payment deleted successfully.' });
  } catch (err) {
    await db.run('ROLLBACK');
    console.error('Error deleting settlement:', err);
    res.status(500).json({ error: 'Failed to delete settlement.' });
  }
});

// --- ACTIVITY LOGS ---

app.get('/api/groups/:id/activities', requireAuth, async (req, res) => {
  const groupId = req.params.id;
  const db = await getDb();
  
  try {
    const logs = await db.all(
      'SELECT * FROM activity_logs WHERE group_id = ? ORDER BY created_at DESC',
      [groupId]
    );
    res.json(logs);
  } catch (err) {
    console.error('Error fetching activities:', err);
    res.status(500).json({ error: 'Failed to fetch activities.' });
  }
});

// --- RECURRING TEMPLATES ---

app.post('/api/groups/:id/recurring', requireAuth, async (req, res) => {
  const groupId = req.params.id;
  const { paidByMemberId, amount, description, category, frequency, nextDueDate } = req.body;

  if (!paidByMemberId || !amount || !description || !category || !frequency || !nextDueDate) {
    return res.status(400).json({ error: 'Missing recurring template fields.' });
  }

  const db = await getDb();

  try {
    await db.run('BEGIN TRANSACTION');

    const templateId = crypto.randomUUID();
    await db.run(
      `INSERT INTO recurring_templates (id, group_id, paid_by_member_id, amount, description, category, frequency, next_due_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [templateId, groupId, paidByMemberId, amount, sanitize(description), sanitize(category), frequency, nextDueDate]
    );

    const creator = await db.get('SELECT name FROM members WHERE id = ?', [paidByMemberId]);
    const logId = crypto.randomUUID();
    await db.run(
      'INSERT INTO activity_logs (id, group_id, action_type, description) VALUES (?, ?, ?, ?)',
      [logId, groupId, 'create_template', `${creator ? creator.name : 'Someone'} created recurring template for "${sanitize(description)}" of ₹${parseFloat(amount).toFixed(2)} (${frequency}).`]
    );

    await db.run('COMMIT');
    res.status(201).json({ id: templateId, message: 'Recurring bill template saved successfully.' });
  } catch (err) {
    await db.run('ROLLBACK');
    console.error('Error creating recurring template:', err);
    res.status(500).json({ error: 'Failed to create recurring template.' });
  }
});

app.get('/api/groups/:id/recurring', requireAuth, async (req, res) => {
  const groupId = req.params.id;
  const db = await getDb();
  
  try {
    const templates = await db.all(`
      SELECT r.*, m.name AS paid_by_name 
      FROM recurring_templates r
      JOIN members m ON r.paid_by_member_id = m.id
      WHERE r.group_id = ?
      ORDER BY r.created_at DESC
    `, [groupId]);
    res.json(templates);
  } catch (err) {
    console.error('Error fetching recurring templates:', err);
    res.status(500).json({ error: 'Failed to fetch recurring templates.' });
  }
});

// --- EXPENSE TEMPLATES / QUICK-ADD (#15) ---

app.post('/api/groups/:id/templates', requireAuth, async (req, res) => {
  const groupId = req.params.id;
  const { description, amount, category, splitType, currency } = req.body;
  
  if (!description || !amount || !category) {
    return res.status(400).json({ error: 'Description, amount, and category are required.' });
  }
  
  const db = await getDb();
  
  try {
    const templateId = crypto.randomUUID();
    await db.run(
      `INSERT INTO expense_templates (id, group_id, created_by_user_id, description, amount, category, split_type, currency)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [templateId, groupId, req.user.id, sanitize(description), parseFloat(amount), sanitize(category), splitType || 'equal', currency || 'INR']
    );
    
    const template = await db.get('SELECT * FROM expense_templates WHERE id = ?', [templateId]);
    res.status(201).json(template);
  } catch (err) {
    console.error('Error creating expense template:', err);
    res.status(500).json({ error: 'Failed to create expense template.' });
  }
});

app.get('/api/groups/:id/templates', requireAuth, async (req, res) => {
  const groupId = req.params.id;
  const db = await getDb();
  
  try {
    const templates = await db.all(
      'SELECT * FROM expense_templates WHERE group_id = ? ORDER BY use_count DESC, created_at DESC',
      [groupId]
    );
    res.json(templates);
  } catch (err) {
    console.error('Error fetching expense templates:', err);
    res.status(500).json({ error: 'Failed to fetch expense templates.' });
  }
});

app.delete('/api/templates/:id', requireAuth, async (req, res) => {
  const { id } = req.params;
  const db = await getDb();
  
  try {
    await db.run('DELETE FROM expense_templates WHERE id = ?', [id]);
    res.json({ message: 'Template deleted.' });
  } catch (err) {
    console.error('Error deleting template:', err);
    res.status(500).json({ error: 'Failed to delete template.' });
  }
});

app.post('/api/templates/:id/use', requireAuth, async (req, res) => {
  const { id } = req.params;
  const { paidByMemberId, date } = req.body;
  const db = await getDb();
  
  try {
    const template = await db.get('SELECT * FROM expense_templates WHERE id = ?', [id]);
    if (!template) {
      return res.status(404).json({ error: 'Template not found.' });
    }
    
    if (!paidByMemberId || !date) {
      return res.status(400).json({ error: 'paidByMemberId and date are required.' });
    }
    
    const members = await db.all('SELECT * FROM members WHERE group_id = ?', [template.group_id]);
    if (members.length === 0) {
      return res.status(400).json({ error: 'Group has no members.' });
    }
    
    await db.run('BEGIN TRANSACTION');
    
    const expenseId = crypto.randomUUID();
    await db.run(
      `INSERT INTO expenses (id, group_id, paid_by_member_id, amount, description, category, split_type, date, currency)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [expenseId, template.group_id, paidByMemberId, template.amount, template.description, template.category, template.split_type, date, template.currency || 'INR']
    );
    
    // Equal split among all members
    const share = template.amount / members.length;
    let remaining = template.amount;
    for (let i = 0; i < members.length; i++) {
      const splitId = crypto.randomUUID();
      let roundedShare = Math.round(share * 100) / 100;
      if (i === members.length - 1) {
        roundedShare = Math.round(remaining * 100) / 100;
      }
      remaining -= roundedShare;
      await db.run(
        'INSERT INTO expense_splits (id, expense_id, member_id, amount) VALUES (?, ?, ?, ?)',
        [splitId, expenseId, members[i].id, roundedShare]
      );
    }
    
    // Increment use count
    await db.run('UPDATE expense_templates SET use_count = use_count + 1 WHERE id = ?', [id]);
    
    const payer = await db.get('SELECT name FROM members WHERE id = ?', [paidByMemberId]);
    const logId = crypto.randomUUID();
    await db.run(
      'INSERT INTO activity_logs (id, group_id, action_type, description) VALUES (?, ?, ?, ?)',
      [logId, template.group_id, 'create_expense', `${payer?.name || 'Someone'} quick-added "${template.description}" of ₹${template.amount.toFixed(2)} from template.`]
    );
    
    await db.run('COMMIT');

    emitToGroup(template.group_id, 'expense:created', { expenseId, groupId: template.group_id });

    res.status(201).json({ id: expenseId, message: 'Expense created from template.' });
  } catch (err) {
    await db.run('ROLLBACK');
    console.error('Error using template:', err);
    res.status(500).json({ error: 'Failed to create expense from template.' });
  }
});

// --- GROUP MESSAGES & IN-APP CHAT WITH FAIRBOT (#16) ---

app.get('/api/groups/:id/messages', requireAuth, async (req, res) => {
  const groupId = req.params.id;
  const db = await getDb();
  
  try {
    const rawMessages = await db.all(`
      SELECT gm.*, e.description AS tagged_expense_desc, e.amount AS tagged_expense_amount
      FROM group_messages gm
      LEFT JOIN expenses e ON gm.tagged_expense_id = e.id
      WHERE gm.group_id = ?
      ORDER BY gm.created_at ASC
    `, [groupId]);

    const messages = rawMessages.map(msg => {
      let created_at = msg.created_at;
      if (created_at && typeof created_at === 'string' && !created_at.includes('T') && !created_at.endsWith('Z')) {
        created_at = created_at.replace(' ', 'T') + 'Z';
      }
      return { ...msg, created_at };
    });

    res.json(messages);
  } catch (err) {
    console.error('Error fetching group messages:', err);
    res.status(500).json({ error: 'Failed to fetch group messages.' });
  }
});

app.post('/api/groups/:id/messages', requireAuth, async (req, res) => {
  const groupId = req.params.id;
  const { content, taggedExpenseId, isDirectBot } = req.body;
  
  if (!content || !content.trim()) {
    return res.status(400).json({ error: 'Message content cannot be empty.' });
  }
  
  const db = await getDb();
  
  try {
    const cleanContent = sanitize(content).trim();
    const messageId = crypto.randomUUID();
    const senderName = req.user.name || 'Member';
    
    const nowIso = new Date().toISOString();
    await db.run(
      `INSERT INTO group_messages (id, group_id, user_id, sender_name, content, is_bot, tagged_expense_id, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
      [messageId, groupId, req.user.id, senderName, cleanContent, taggedExpenseId || null, nowIso]
    );
    
    const createdMsg = await db.get(`
      SELECT gm.*, e.description AS tagged_expense_desc, e.amount AS tagged_expense_amount
      FROM group_messages gm
      LEFT JOIN expenses e ON gm.tagged_expense_id = e.id
      WHERE gm.id = ?
    `, [messageId]);
    
    // Broadcast user message via WebSocket
    emitToGroup(groupId, 'chat:message', createdMsg);
    
    // Check if FairBot should respond
    let botMsg = null;
    if (shouldTriggerBot(cleanContent, Boolean(isDirectBot))) {
      const botResponseText = await generateBotResponse(db, groupId, cleanContent, req.user);
      const botMessageId = crypto.randomUUID();
      const botNowIso = new Date().toISOString();
      
      await db.run(
        `INSERT INTO group_messages (id, group_id, user_id, sender_name, content, is_bot, tagged_expense_id, created_at)
         VALUES (?, ?, NULL, 'FairBot 🤖', ?, 1, NULL, ?)`,
        [botMessageId, groupId, botResponseText, botNowIso]
      );
      
      botMsg = await db.get('SELECT * FROM group_messages WHERE id = ?', [botMessageId]);
      
      // Broadcast FairBot reply via WebSocket
      emitToGroup(groupId, 'chat:message', botMsg);
    }
    
    res.status(201).json({
      message: createdMsg,
      botReply: botMsg
    });
  } catch (err) {
    console.error('Error sending group message:', err);
    res.status(500).json({ error: 'Failed to send message.' });
  }
});

app.delete('/api/groups/:id/messages/:messageId', requireAuth, async (req, res) => {
  const { id: groupId, messageId } = req.params;
  const db = await getDb();
  
  try {
    const msg = await db.get('SELECT * FROM group_messages WHERE id = ? AND group_id = ?', [messageId, groupId]);
    if (!msg) {
      return res.status(404).json({ error: 'Message not found.' });
    }
    
    // Only the message sender or group creator can delete non-bot messages
    if (msg.user_id !== req.user.id && !msg.is_bot) {
      return res.status(403).json({ error: 'You can only delete your own messages.' });
    }
    
    await db.run('DELETE FROM group_messages WHERE id = ?', [messageId]);
    emitToGroup(groupId, 'chat:deleted', { messageId, groupId });
    
    res.json({ message: 'Message deleted successfully.' });
  } catch (err) {
    console.error('Error deleting message:', err);
    res.status(500).json({ error: 'Failed to delete message.' });
  }
});

// --- TRIP REPORT CSV EXPORT (#17) ---

app.get('/api/groups/:id/export/csv', requireAuth, async (req, res) => {
  const groupId = req.params.id;
  const db = await getDb();

  try {
    const group = await db.get('SELECT * FROM groups WHERE id = ?', [groupId]);
    if (!group) {
      return res.status(404).json({ error: 'Group not found.' });
    }

    const members = await db.all('SELECT * FROM members WHERE group_id = ?', [groupId]);
    const expenses = await db.all(`
      SELECT e.*, m.name AS paid_by_name
      FROM expenses e
      JOIN members m ON e.paid_by_member_id = m.id
      WHERE e.group_id = ?
      ORDER BY e.date ASC, e.created_at ASC
    `, [groupId]);

    const splits = await db.all(`
      SELECT es.*, m.name AS member_name
      FROM expense_splits es
      JOIN expenses e ON es.expense_id = e.id
      JOIN members m ON es.member_id = m.id
      WHERE e.group_id = ?
    `, [groupId]);

    const settlementHistory = await db.all(`
      SELECT s.*, m1.name AS from_name, m2.name AS to_name
      FROM settlements_history s
      LEFT JOIN members m1 ON s.from_member_id = m1.id
      LEFT JOIN members m2 ON s.to_member_id = m2.id
      WHERE s.group_id = ?
      ORDER BY s.date ASC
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

    settlementHistory.forEach(s => {
      if (s.status === 'approved') {
        const debtor = balances.find(b => b.memberId === s.from_member_id);
        const creditor = balances.find(b => b.memberId === s.to_member_id);
        if (debtor) debtor.balance += s.amount;
        if (creditor) creditor.balance -= s.amount;
      }
    });

    const balancesClone = balances.map(b => ({ ...b }));
    const settlements = simplifyDebts(balancesClone);

    const escapeCsv = (val) => {
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    let csv = '\uFEFF'; // UTF-8 BOM for Excel compatibility

    // Header Metadata
    csv += `${escapeCsv('FairSplit - Trip & Group Expense Report')}\r\n`;
    csv += `${escapeCsv('Group Name')},${escapeCsv(group.name)}\r\n`;
    csv += `${escapeCsv('Description')},${escapeCsv(group.description || 'N/A')}\r\n`;
    csv += `${escapeCsv('Generated At')},${escapeCsv(new Date().toLocaleString())}\r\n`;
    csv += `${escapeCsv('Total Expenses')},${escapeCsv(expenses.reduce((sum, e) => sum + e.amount, 0).toFixed(2))}\r\n`;
    csv += `\r\n`;

    // Section 1: Itemized Expenses
    csv += `${escapeCsv('--- 1. ITEMIZED EXPENSES ---')}\r\n`;
    csv += [
      escapeCsv('Date'),
      escapeCsv('Description'),
      escapeCsv('Category'),
      escapeCsv('Paid By'),
      escapeCsv('Amount'),
      escapeCsv('Currency'),
      escapeCsv('Split Type'),
      escapeCsv('Splits (Member: Share)')
    ].join(',') + '\r\n';

    expenses.forEach(e => {
      const expSplits = splits.filter(s => s.expense_id === e.id);
      const splitStr = expSplits.map(s => `${s.member_name}: ₹${s.amount.toFixed(2)}`).join(' | ');

      csv += [
        escapeCsv(e.date),
        escapeCsv(e.description),
        escapeCsv(e.category),
        escapeCsv(e.paid_by_name),
        escapeCsv(e.amount.toFixed(2)),
        escapeCsv(e.currency || 'INR'),
        escapeCsv(e.split_type),
        escapeCsv(splitStr)
      ].join(',') + '\r\n';
    });

    csv += `\r\n`;

    // Section 2: Member Balances
    csv += `${escapeCsv('--- 2. MEMBER BALANCES SUMMARY ---')}\r\n`;
    csv += [
      escapeCsv('Member Name'),
      escapeCsv('Total Paid (₹)'),
      escapeCsv('Total Owed (₹)'),
      escapeCsv('Net Balance (₹)'),
      escapeCsv('Settlement Status')
    ].join(',') + '\r\n';

    balances.forEach(b => {
      const status = b.balance > 0.01 
        ? 'Will Receive Money' 
        : b.balance < -0.01 
          ? 'Needs to Pay Money' 
          : 'Settled Up';
      csv += [
        escapeCsv(b.name),
        escapeCsv(b.paid.toFixed(2)),
        escapeCsv(b.owed.toFixed(2)),
        escapeCsv((b.balance >= 0 ? '+' : '') + b.balance.toFixed(2)),
        escapeCsv(status)
      ].join(',') + '\r\n';
    });

    csv += `\r\n`;

    // Section 3: Recommended Settle-Up Transfers
    csv += `${escapeCsv('--- 3. RECOMMENDED MIN-CASH-FLOW SETTLEMENTS ---')}\r\n`;
    csv += [
      escapeCsv('Debtor (From)'),
      escapeCsv('Creditor (To)'),
      escapeCsv('Amount to Transfer (₹)'),
      escapeCsv('Action Note')
    ].join(',') + '\r\n';

    if (settlements.length === 0) {
      csv += `${escapeCsv('All members are currently settled up!')},,,` + '\r\n';
    } else {
      settlements.forEach(s => {
        csv += [
          escapeCsv(s.fromName || s.from),
          escapeCsv(s.toName || s.to),
          escapeCsv(s.amount.toFixed(2)),
          escapeCsv(`${s.fromName || s.from} pays ${s.toName || s.to} ₹${s.amount.toFixed(2)} to clear debt`)
        ].join(',') + '\r\n';
      });
    }

    csv += `\r\n`;

    // Section 4: Settlement History
    csv += `${escapeCsv('--- 4. SETTLEMENT PAYMENT HISTORY ---')}\r\n`;
    csv += [
      escapeCsv('Date'),
      escapeCsv('From (Sender)'),
      escapeCsv('To (Receiver)'),
      escapeCsv('Amount (₹)'),
      escapeCsv('Status')
    ].join(',') + '\r\n';

    if (settlementHistory.length === 0) {
      csv += `${escapeCsv('No settlements recorded yet.')},,,,` + '\r\n';
    } else {
      settlementHistory.forEach(s => {
        csv += [
          escapeCsv(s.date),
          escapeCsv(s.from_name || 'Member'),
          escapeCsv(s.to_name || 'Member'),
          escapeCsv(parseFloat(s.amount).toFixed(2)),
          escapeCsv(s.status || 'approved')
        ].join(',') + '\r\n';
      });
    }

    const sanitizedFilename = (group.name || 'Group').replace(/[^a-zA-Z0-9_-]/g, '_');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="FairSplit_${sanitizedFilename}_Report.csv"`);
    res.send(csv);
  } catch (err) {
    console.error('Error exporting group CSV:', err);
    res.status(500).json({ error: 'Failed to export group report as CSV.' });
  }
});

// --- START SERVER ---

server.listen(PORT, () => {
  console.log(`Smart Expense Splitter backend running on http://localhost:${PORT}`);
});
