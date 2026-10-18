let baseUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
// baseUrl = 'https://metal-points-repeat.loca.lt/api';

if (baseUrl && !baseUrl.endsWith('/api') && !baseUrl.endsWith('/api/')) {
  baseUrl = baseUrl.replace(/\/$/, '') + '/api';
}
const API_BASE_URL = baseUrl;

// Helper to get headers with Auth token and tunnel-bypass attached
function getHeaders(contentType = 'application/json') {
  const token = localStorage.getItem('token');
  const headers = {
    'Bypass-Tunnel-Reminder': 'true',
    'ngrok-skip-browser-warning': 'true'
  };
  if (contentType) {
    headers['Content-Type'] = contentType;
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

// --- AUTHENTICATION ---

export async function login(email, password) {
  const response = await fetch(`${API_BASE_URL}/auth/login`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error || 'Login failed');
  }
  return response.json();
}

export async function register(name, email, password) {
  const response = await fetch(`${API_BASE_URL}/auth/register`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ name, email, password }),
  });
  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error || 'Registration failed');
  }
  return response.json();
}

export async function fetchCurrentUser() {
  const response = await fetch(`${API_BASE_URL}/auth/me`, {
    headers: getHeaders(null)
  });
  if (!response.ok) {
    throw new Error('Failed to fetch user profile');
  }
  return response.json();
}

export async function logout() {
  try {
    await fetch(`${API_BASE_URL}/auth/logout`, {
      method: 'POST',
      headers: getHeaders(null)
    });
  } catch (err) {
    console.error('Logout request failed:', err);
  }
  localStorage.removeItem('token');
}

export async function searchUsersByEmail(query) {
  const response = await fetch(`${API_BASE_URL}/users/search?q=${encodeURIComponent(query)}`, {
    headers: getHeaders(null)
  });
  if (!response.ok) {
    throw new Error('Failed to search users');
  }
  return response.json();
}

// --- USER PROFILE (#7) ---

export async function updateProfile(data) {
  const response = await fetch(`${API_BASE_URL}/auth/profile`, {
    method: 'PUT',
    headers: getHeaders(),
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error || 'Failed to update profile');
  }
  return response.json();
}

export async function changePassword(oldPassword, newPassword) {
  const response = await fetch(`${API_BASE_URL}/auth/password`, {
    method: 'PUT',
    headers: getHeaders(),
    body: JSON.stringify({ oldPassword, newPassword }),
  });
  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error || 'Failed to change password');
  }
  return response.json();
}

// --- GROUPS ---

export async function fetchGroups(archived = false) {
  const response = await fetch(`${API_BASE_URL}/groups?archived=${archived}`, {
    headers: getHeaders(null)
  });
  if (!response.ok) {
    throw new Error('Failed to fetch groups');
  }
  return response.json();
}

export async function fetchGroupDetails(groupId) {
  const response = await fetch(`${API_BASE_URL}/groups/${groupId}`, {
    headers: getHeaders(null)
  });
  if (!response.ok) {
    throw new Error('Failed to fetch group details');
  }
  return response.json();
}

export async function createGroup(groupData) {
  const response = await fetch(`${API_BASE_URL}/groups`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(groupData),
  });
  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error || 'Failed to create group');
  }
  return response.json();
}

// --- GROUP MANAGEMENT (#8) ---

export async function editGroup(groupId, data) {
  const response = await fetch(`${API_BASE_URL}/groups/${groupId}`, {
    method: 'PUT',
    headers: getHeaders(),
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error || 'Failed to update group');
  }
  return response.json();
}

export async function deleteGroup(groupId) {
  const response = await fetch(`${API_BASE_URL}/groups/${groupId}`, {
    method: 'DELETE',
    headers: getHeaders(null),
  });
  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error || 'Failed to delete group');
  }
  return response.json();
}

export async function leaveGroup(groupId) {
  const response = await fetch(`${API_BASE_URL}/groups/${groupId}/leave`, {
    method: 'POST',
    headers: getHeaders(null),
  });
  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error || 'Failed to leave group');
  }
  return response.json();
}

export async function archiveGroup(groupId) {
  const response = await fetch(`${API_BASE_URL}/groups/${groupId}/archive`, {
    method: 'PUT',
    headers: getHeaders(null),
  });
  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error || 'Failed to archive group');
  }
  return response.json();
}

export async function addMemberToGroup(groupId, memberData) {
  const response = await fetch(`${API_BASE_URL}/groups/${groupId}/members`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(memberData),
  });
  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error || 'Failed to add member');
  }
  return response.json();
}

// --- EXPENSES ---

export async function addExpense(groupId, expenseData) {
  const response = await fetch(`${API_BASE_URL}/groups/${groupId}/expenses`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(expenseData),
  });
  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error || 'Failed to add expense');
  }
  return response.json();
}

export async function deleteExpense(expenseId) {
  const response = await fetch(`${API_BASE_URL}/expenses/${expenseId}`, {
    method: 'DELETE',
    headers: getHeaders(null)
  });
  if (!response.ok) {
    throw new Error('Failed to delete expense');
  }
  return response.json();
}

// Filtered Expenses (#9)
export async function fetchFilteredExpenses(groupId, filters = {}) {
  const params = new URLSearchParams();
  if (filters.search) params.set('search', filters.search);
  if (filters.category && filters.category !== 'All') params.set('category', filters.category);
  if (filters.dateFrom) params.set('dateFrom', filters.dateFrom);
  if (filters.dateTo) params.set('dateTo', filters.dateTo);
  if (filters.minAmount) params.set('minAmount', filters.minAmount);
  if (filters.maxAmount) params.set('maxAmount', filters.maxAmount);
  if (filters.sortBy) params.set('sortBy', filters.sortBy);
  if (filters.sortOrder) params.set('sortOrder', filters.sortOrder);

  const response = await fetch(`${API_BASE_URL}/groups/${groupId}/expenses?${params.toString()}`, {
    headers: getHeaders(null)
  });
  if (!response.ok) {
    throw new Error('Failed to fetch filtered expenses');
  }
  return response.json();
}

// --- SETTLEMENTS ---

export async function fetchSettlements(groupId) {
  const response = await fetch(`${API_BASE_URL}/groups/${groupId}/settlements`, {
    headers: getHeaders(null)
  });
  if (!response.ok) {
    throw new Error('Failed to fetch settlements');
  }
  return response.json();
}

export async function fetchInsights(groupId) {
  const response = await fetch(`${API_BASE_URL}/groups/${groupId}/insights`, {
    headers: getHeaders(null)
  });
  if (!response.ok) {
    throw new Error('Failed to fetch insights');
  }
  return response.json();
}

export async function recordSettlement(groupId, settlementData) {
  const response = await fetch(`${API_BASE_URL}/groups/${groupId}/settlements`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(settlementData),
  });
  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error || 'Failed to record settlement');
  }
  return response.json();
}

export async function fetchSettlementsHistory(groupId) {
  const response = await fetch(`${API_BASE_URL}/groups/${groupId}/settlements/history`, {
    headers: getHeaders(null)
  });
  if (!response.ok) {
    throw new Error('Failed to fetch settlements history');
  }
  return response.json();
}

export async function deleteSettlement(settlementId) {
  const response = await fetch(`${API_BASE_URL}/settlements/${settlementId}`, {
    method: 'DELETE',
    headers: getHeaders(null)
  });
  if (!response.ok) {
    throw new Error('Failed to delete settlement');
  }
  return response.json();
}

export async function fetchActivities(groupId) {
  const response = await fetch(`${API_BASE_URL}/groups/${groupId}/activities`, {
    headers: getHeaders(null)
  });
  if (!response.ok) {
    throw new Error('Failed to fetch activity logs');
  }
  return response.json();
}

export async function createRecurring(groupId, templateData) {
  const response = await fetch(`${API_BASE_URL}/groups/${groupId}/recurring`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(templateData),
  });
  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error || 'Failed to create recurring template');
  }
  return response.json();
}

export async function fetchRecurring(groupId) {
  const response = await fetch(`${API_BASE_URL}/groups/${groupId}/recurring`, {
    headers: getHeaders(null)
  });
  if (!response.ok) {
    throw new Error('Failed to fetch recurring templates');
  }
  return response.json();
}

export async function approveSettlement(settlementId) {
  const response = await fetch(`${API_BASE_URL}/settlements/${settlementId}/approve`, {
    method: 'POST',
    headers: getHeaders(null)
  });
  if (!response.ok) {
    throw new Error('Failed to approve settlement');
  }
  return response.json();
}

export async function rejectSettlement(settlementId) {
  const response = await fetch(`${API_BASE_URL}/settlements/${settlementId}/reject`, {
    method: 'POST',
    headers: getHeaders(null)
  });
  if (!response.ok) {
    throw new Error('Failed to reject settlement');
  }
  return response.json();
}

// --- NOTIFICATIONS (#4) ---

export async function fetchNotifications() {
  const response = await fetch(`${API_BASE_URL}/notifications`, {
    headers: getHeaders(null)
  });
  if (!response.ok) {
    throw new Error('Failed to fetch notifications');
  }
  return response.json();
}

export async function markNotificationRead(notificationId) {
  const response = await fetch(`${API_BASE_URL}/notifications/${notificationId}/read`, {
    method: 'PUT',
    headers: getHeaders(null)
  });
  if (!response.ok) {
    throw new Error('Failed to mark notification as read');
  }
  return response.json();
}

export async function markAllNotificationsRead() {
  const response = await fetch(`${API_BASE_URL}/notifications/read-all`, {
    method: 'PUT',
    headers: getHeaders(null)
  });
  if (!response.ok) {
    throw new Error('Failed to mark all notifications as read');
  }
  return response.json();
}

// --- COMMENTS (#10) ---

export async function fetchExpenseComments(expenseId) {
  const response = await fetch(`${API_BASE_URL}/expenses/${expenseId}/comments`, {
    headers: getHeaders(null)
  });
  if (!response.ok) {
    throw new Error('Failed to fetch comments');
  }
  return response.json();
}

export async function addComment(expenseId, content) {
  const response = await fetch(`${API_BASE_URL}/expenses/${expenseId}/comments`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ content }),
  });
  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error || 'Failed to add comment');
  }
  return response.json();
}

// --- EXPENSE TEMPLATES (#15) ---

export async function saveExpenseTemplate(groupId, data) {
  const response = await fetch(`${API_BASE_URL}/groups/${groupId}/templates`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error || 'Failed to save template');
  }
  return response.json();
}

export async function fetchExpenseTemplates(groupId) {
  const response = await fetch(`${API_BASE_URL}/groups/${groupId}/templates`, {
    headers: getHeaders(null)
  });
  if (!response.ok) {
    throw new Error('Failed to fetch expense templates');
  }
  return response.json();
}

export async function deleteExpenseTemplate(templateId) {
  const response = await fetch(`${API_BASE_URL}/templates/${templateId}`, {
    method: 'DELETE',
    headers: getHeaders(null)
  });
  if (!response.ok) {
    throw new Error('Failed to delete template');
  }
  return response.json();
}

export async function useExpenseTemplate(templateId, data) {
  const response = await fetch(`${API_BASE_URL}/templates/${templateId}/use`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error || 'Failed to use template');
  }
  return response.json();
}

// --- CURRENCY (#2) ---

export async function fetchCurrencies() {
  const response = await fetch(`${API_BASE_URL}/currencies`, {
    headers: getHeaders(null)
  });
  if (!response.ok) {
    throw new Error('Failed to fetch currencies');
  }
  return response.json();
}

// --- GROUP MESSAGES & IN-APP CHAT WITH FAIRBOT (#16) ---

export async function fetchGroupMessages(groupId) {
  const response = await fetch(`${API_BASE_URL}/groups/${groupId}/messages`, {
    headers: getHeaders(null)
  });
  if (!response.ok) {
    throw new Error('Failed to fetch group messages');
  }
  return response.json();
}

export async function sendGroupMessage(groupId, data) {
  const response = await fetch(`${API_BASE_URL}/groups/${groupId}/messages`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error || 'Failed to send message');
  }
  return response.json();
}

export async function deleteGroupMessage(groupId, messageId) {
  const response = await fetch(`${API_BASE_URL}/groups/${groupId}/messages/${messageId}`, {
    method: 'DELETE',
    headers: getHeaders(null)
  });
  if (!response.ok) {
    throw new Error('Failed to delete message');
  }
  return response.json();
}

// --- TRIP REPORT CSV EXPORT URL (#17) ---

export function getGroupCsvExportUrl(groupId) {
  return `${API_BASE_URL}/groups/${groupId}/export/csv`;
}
