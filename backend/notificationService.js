/**
 * Notification Service — In-App Notifications (#4)
 * 
 * Creates and manages notifications for group events.
 * Notifications are stored in the database and served via API.
 */
import crypto from 'crypto';
import { getDb } from './database.js';

/**
 * Create a notification for a specific user.
 * @param {string} userId - Target user ID
 * @param {string} groupId - Related group ID (optional)
 * @param {string} type - Notification type
 * @param {string} title - Notification title
 * @param {string} message - Notification body
 */
export async function createNotification(userId, groupId, type, title, message) {
  const db = await getDb();
  const id = crypto.randomUUID();
  try {
    await db.run(
      'INSERT INTO notifications (id, user_id, group_id, type, title, message) VALUES (?, ?, ?, ?, ?, ?)',
      [id, userId, groupId || null, type, title, message]
    );
  } catch (err) {
    console.error('Failed to create notification:', err);
  }
  return id;
}

/**
 * Notify all members of a group (except the actor).
 * @param {string} groupId - Group ID
 * @param {string} excludeUserId - User ID to exclude (the person who performed the action)
 * @param {string} type - Notification type
 * @param {string} title - Notification title
 * @param {string} message - Notification body
 */
export async function notifyGroupMembers(groupId, excludeUserId, type, title, message) {
  const db = await getDb();
  try {
    const members = await db.all(
      'SELECT DISTINCT user_id FROM members WHERE group_id = ? AND user_id IS NOT NULL AND user_id != ?',
      [groupId, excludeUserId]
    );
    
    for (const member of members) {
      await createNotification(member.user_id, groupId, type, title, message);
    }
  } catch (err) {
    console.error('Failed to notify group members:', err);
  }
}

/**
 * Get all notifications for a user.
 * @param {string} userId - User ID
 * @param {number} limit - Max notifications to return
 * @returns {Object} { notifications, unreadCount }
 */
export async function getUserNotifications(userId, limit = 50) {
  const db = await getDb();
  try {
    const notifications = await db.all(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?',
      [userId, limit]
    );
    
    const unreadResult = await db.get(
      'SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND is_read = 0',
      [userId]
    );
    
    return {
      notifications,
      unreadCount: unreadResult?.count || 0
    };
  } catch (err) {
    console.error('Failed to fetch notifications:', err);
    return { notifications: [], unreadCount: 0 };
  }
}

/**
 * Mark a notification as read.
 * @param {string} notificationId - Notification ID
 * @param {string} userId - User ID (for ownership check)
 */
export async function markAsRead(notificationId, userId) {
  const db = await getDb();
  await db.run(
    'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?',
    [notificationId, userId]
  );
}

/**
 * Mark all notifications as read for a user.
 * @param {string} userId - User ID
 */
export async function markAllAsRead(userId) {
  const db = await getDb();
  await db.run(
    'UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0',
    [userId]
  );
}
