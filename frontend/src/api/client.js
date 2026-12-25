const TOKEN_STORAGE_KEY = 'jobtrack_token';
const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

let unauthorizedHandler = null;

export class ApiError extends Error {
  constructor(status, code, message, details = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = Array.isArray(details) ? details : [];
  }
}

export function getToken() {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setToken(token) {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export function clearToken() {
  setToken(null);
}

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = typeof handler === 'function' ? handler : null;
}

export function extractFieldErrors(error) {
  if (!error || !Array.isArray(error.details)) {
    return {};
  }
  const map = {};
  for (const item of error.details) {
    if (item?.field && item?.message && !map[item.field]) {
      map[item.field] = item.message;
    }
  }
  return map;
}

async function request(path, options = {}) {
  const { method = 'GET', body, headers = {}, skipUnauthorizedHandler = false } = options;
  const token = getToken();

  const requestHeaders = { ...headers };
  if (token) {
    requestHeaders.Authorization = `Bearer ${token}`;
  }

  let requestBody;
  if (body !== undefined) {
    if (body instanceof FormData) {
      requestBody = body;
    } else {
      requestHeaders['Content-Type'] = 'application/json';
      requestBody = JSON.stringify(body);
    }
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: requestHeaders,
    body: requestBody,
  });

  const contentType = response.headers.get('content-type') || '';
  let payload = null;
  if (contentType.includes('application/json')) {
    payload = await response.json().catch(() => null);
  } else {
    const text = await response.text().catch(() => '');
    payload = text ? { message: text } : null;
  }

  if (!response.ok) {
    const errObj = payload?.error || {};
    const code = errObj.code || (response.status === 401 ? 'UNAUTHORIZED' : 'REQUEST_ERROR');
    const message =
      errObj.message || payload?.message || `Request failed with status ${response.status}`;
    const details = errObj.details || [];

    if (
      (response.status === 401 || (response.status === 403 && code === 'EMAIL_NOT_VERIFIED')) &&
      !skipUnauthorizedHandler &&
      unauthorizedHandler
    ) {
      unauthorizedHandler();
    }

    throw new ApiError(response.status, code, message, details);
  }

  return payload;
}

function buildQuery(params = {}) {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.set(key, String(value));
    }
  }
  const qs = searchParams.toString();
  return qs ? `?${qs}` : '';
}

export const authApi = {
  emailStatus: () => request('/auth/email-status', { skipUnauthorizedHandler: true }),
  register: (data) =>
    request('/auth/register', { method: 'POST', body: data, skipUnauthorizedHandler: true }),
  login: (data) =>
    request('/auth/login', { method: 'POST', body: data, skipUnauthorizedHandler: true }),
  verifyEmail: (data) =>
    request('/auth/verify-email', { method: 'POST', body: data, skipUnauthorizedHandler: true }),
  resendVerification: (data) =>
    request('/auth/resend-verification', {
      method: 'POST',
      body: data,
      skipUnauthorizedHandler: true,
    }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  me: () => request('/auth/me'),
  updateProfile: (data) => request('/auth/profile', { method: 'PATCH', body: data }),
  changePassword: (data) => request('/auth/password', { method: 'PATCH', body: data }),
};

export const applicationsApi = {
  list: (params = {}) => request(`/applications${buildQuery(params)}`),
  get: (id) => request(`/applications/${id}`),
  create: (data) => request('/applications', { method: 'POST', body: data }),
  update: (id, data) => request(`/applications/${id}`, { method: 'PATCH', body: data }),
  updateStatus: (id, data) => request(`/applications/${id}/status`, { method: 'PATCH', body: data }),
  remove: (id) => request(`/applications/${id}`, { method: 'DELETE' }),
  history: (id) => request(`/applications/${id}/history`),
  listDocuments: (id) => request(`/applications/${id}/documents`),
  attachDocument: (id, documentId) =>
    request(`/applications/${id}/documents`, { method: 'POST', body: { document_id: documentId } }),
  detachDocument: (id, documentId) =>
    request(`/applications/${id}/documents/${documentId}`, { method: 'DELETE' }),
  listContacts: (id) => request(`/applications/${id}/contacts`),
  attachContact: (id, contactId) =>
    request(`/applications/${id}/contacts`, { method: 'POST', body: { contact_id: contactId } }),
  detachContact: (id, contactId) =>
    request(`/applications/${id}/contacts/${contactId}`, { method: 'DELETE' }),
};

export const analyticsApi = {
  summary: () => request('/analytics/summary'),
  distribution: () => request('/analytics/distribution'),
  trends: (months = 6) => request(`/analytics/trends${buildQuery({ months })}`),
};

export const interviewsApi = {
  list: (params = {}) => request(`/interviews${buildQuery(params)}`),
  upcoming: (limit = 5) => request(`/interviews/upcoming${buildQuery({ limit })}`),
  getById: (id) => request(`/interviews/${id}`),
  create: (data) => request('/interviews', { method: 'POST', body: data }),
  update: (id, data) => request(`/interviews/${id}`, { method: 'PATCH', body: data }),
  remove: (id) => request(`/interviews/${id}`, { method: 'DELETE' }),
};

export const remindersApi = {
  list: (params = {}) => request(`/reminders${buildQuery(params)}`),
  create: (data) => request('/reminders', { method: 'POST', body: data }),
  update: (id, data) => request(`/reminders/${id}`, { method: 'PATCH', body: data }),
  remove: (id) => request(`/reminders/${id}`, { method: 'DELETE' }),
};

export const notificationsApi = {
  list: (params = {}) => request(`/notifications${buildQuery(params)}`),
  unreadCount: () => request('/notifications/unread-count'),
  markRead: (id) => request(`/notifications/${id}/read`, { method: 'PATCH' }),
  markAllRead: () => request('/notifications/read-all', { method: 'POST' }),
};

function parseDownloadFilename(contentDisposition, fallbackName) {
  if (!contentDisposition) return fallbackName;
  const utfMatch = contentDisposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (utfMatch?.[1]) {
    try {
      return decodeURIComponent(utfMatch[1]);
    } catch {
      return utfMatch[1];
    }
  }
  const quotedMatch = contentDisposition.match(/filename="([^"]+)"/i);
  if (quotedMatch?.[1]) return quotedMatch[1];
  const plainMatch = contentDisposition.match(/filename=([^;\s]+)/i);
  if (plainMatch?.[1]) return plainMatch[1];
  return fallbackName;
}

async function downloadAuthenticatedBlob(path, fallbackFilename) {
  const token = getToken();
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, { method: 'GET', headers });

  if (!response.ok) {
    const contentType = response.headers.get('content-type') || '';
    const payload = contentType.includes('application/json')
      ? await response.json().catch(() => null)
      : null;
    const errObj = payload?.error || {};
    const code = errObj.code || (response.status === 401 ? 'UNAUTHORIZED' : 'REQUEST_ERROR');
    const message = errObj.message || `Download failed with status ${response.status}`;
    if (
      (response.status === 401 || (response.status === 403 && code === 'EMAIL_NOT_VERIFIED')) &&
      unauthorizedHandler
    ) {
      unauthorizedHandler();
    }
    throw new ApiError(response.status, code, message, errObj.details || []);
  }

  const blob = await response.blob();
  const filename = parseDownloadFilename(
    response.headers.get('content-disposition'),
    fallbackFilename
  );
  return { blob, filename };
}

export function triggerBlobDownload(blob, filename) {
  if (typeof URL?.createObjectURL !== 'function') {
    return;
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const documentsApi = {
  list: (params = {}) => request(`/documents${buildQuery(params)}`),
  getById: (id) => request(`/documents/${id}`),
  upload: (formData) => request('/documents', { method: 'POST', body: formData }),
  update: (id, data) => request(`/documents/${id}`, { method: 'PATCH', body: data }),
  setDefault: (id) => request(`/documents/${id}/default`, { method: 'POST' }),
  uploadVersion: (id, formData) =>
    request(`/documents/${id}/versions`, { method: 'POST', body: formData }),
  downloadUrl: (id, version) => `${API_BASE}/documents/${id}/download${buildQuery({ version })}`,
  downloadBlob: (id, version) =>
    downloadAuthenticatedBlob(
      `/documents/${id}/download${buildQuery({ version })}`,
      `document-${id}`
    ),
  remove: (id) => request(`/documents/${id}`, { method: 'DELETE' }),
};

export const contactsApi = {
  list: (params = {}) => request(`/contacts${buildQuery(params)}`),
  upcoming: (limit = 5) => request(`/contacts/upcoming${buildQuery({ limit })}`),
  getById: (id) => request(`/contacts/${id}`),
  create: (data) => request('/contacts', { method: 'POST', body: data }),
  update: (id, data) => request(`/contacts/${id}`, { method: 'PATCH', body: data }),
  remove: (id) => request(`/contacts/${id}`, { method: 'DELETE' }),
  addInteraction: (id, data) =>
    request(`/contacts/${id}/interactions`, { method: 'POST', body: data }),
  removeInteraction: (id, interactionId) =>
    request(`/contacts/${id}/interactions/${interactionId}`, { method: 'DELETE' }),
};

export const adminApi = {
  stats: () => request('/admin/stats'),
  users: (params = {}) => request(`/admin/users${buildQuery(params)}`),
  updateUserStatus: (id, data) =>
    request(`/admin/users/${id}/status`, { method: 'PATCH', body: data }),
  updateUserRole: (id, data) =>
    request(`/admin/users/${id}/role`, { method: 'PATCH', body: data }),
  deleteUser: (id) => request(`/admin/users/${id}`, { method: 'DELETE' }),
  auditLogs: (params = {}) => request(`/admin/audit-logs${buildQuery(params)}`),
};

async function exportAndDownload(endpoint, params, fallbackFilename) {
  const { blob, filename } = await downloadAuthenticatedBlob(
    `${endpoint}${buildQuery(params)}`,
    fallbackFilename
  );
  triggerBlobDownload(blob, filename);
  return { blob, filename };
}

export const exportsApi = {
  downloadApplicationsCsv: (params = {}) =>
    exportAndDownload('/exports/applications.csv', params, 'jobtrack-applications.csv'),
  downloadApplicationsPdf: (params = {}) =>
    exportAndDownload('/exports/applications.pdf', params, 'jobtrack-applications-report.pdf'),
  downloadInterviewsCsv: (params = {}) =>
    exportAndDownload('/exports/interviews.csv', params, 'jobtrack-interviews.csv'),
  downloadInterviewsPdf: (params = {}) =>
    exportAndDownload('/exports/interviews.pdf', params, 'jobtrack-interviews-report.pdf'),
  downloadAnalyticsCsv: (params = {}) =>
    exportAndDownload('/exports/analytics.csv', params, 'jobtrack-analytics.csv'),
  downloadAnalyticsPdf: (params = {}) =>
    exportAndDownload('/exports/analytics.pdf', params, 'jobtrack-analytics-report.pdf'),
};

export const copilotApi = {
  suggestions: () => request('/copilot/suggestions'),
  chat: (payload) => request('/copilot/chat', { method: 'POST', body: payload }),
  transcribe: ({ audioBlob, filename = 'voice-query.wav', languageCode, durationSeconds }) => {
    const formData = new FormData();
    formData.append('audio', audioBlob, filename);
    if (languageCode) {
      formData.append('languageCode', languageCode);
    }
    if (Number.isFinite(durationSeconds) && durationSeconds > 0) {
      formData.append('durationSeconds', String(durationSeconds));
    }
    return request('/copilot/transcribe', { method: 'POST', body: formData });
  },
};

export const interviewTrainerApi = {
  status: () => request('/interview-trainer/status'),
  listSessions: (params = {}) => request(`/interview-trainer/sessions${buildQuery(params)}`),
  getSession: (id) => request(`/interview-trainer/sessions/${id}`),
  createSession: (payload) =>
    request('/interview-trainer/sessions', { method: 'POST', body: payload }),
  submitAnswer: (id, payload) =>
    request(`/interview-trainer/sessions/${id}/answer`, { method: 'POST', body: payload }),
  finishSession: (id) =>
    request(`/interview-trainer/sessions/${id}/finish`, { method: 'POST' }),
  deleteSession: (id) =>
    request(`/interview-trainer/sessions/${id}`, { method: 'DELETE' }),
  transcribeVoice: ({
    sessionId,
    audioBlob,
    filename = 'voice-answer.wav',
    languageCode,
    durationSeconds,
  }) => {
    const formData = new FormData();
    formData.append('audio', audioBlob, filename);
    if (sessionId) {
      formData.append('sessionId', String(sessionId));
    }
    if (languageCode) {
      formData.append('languageCode', languageCode);
    }
    if (Number.isFinite(durationSeconds) && durationSeconds > 0) {
      formData.append('durationSeconds', String(durationSeconds));
    }
    return request('/interview-trainer/voice/transcribe', { method: 'POST', body: formData });
  },
  speakQuestion: async ({ text, sessionId, languageCode, voice }) => {
    const token = getToken();
    const headers = { 'Content-Type': 'application/json' };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const bodyPayload = { text };
    if (sessionId) bodyPayload.sessionId = sessionId;
    if (languageCode) bodyPayload.languageCode = languageCode;
    if (voice) bodyPayload.voice = voice;

    const response = await fetch(`${API_BASE}/interview-trainer/voice/speak`, {
      method: 'POST',
      headers,
      body: JSON.stringify(bodyPayload),
    });

    if (!response.ok) {
      const contentType = response.headers.get('content-type') || '';
      const payload = contentType.includes('application/json')
        ? await response.json().catch(() => null)
        : null;
      const errObj = payload?.error || {};
      const code = errObj.code || (response.status === 401 ? 'UNAUTHORIZED' : 'REQUEST_ERROR');
      const message =
        errObj.message || payload?.message || `Voice playback failed with status ${response.status}`;
      if (
        (response.status === 401 || (response.status === 403 && code === 'EMAIL_NOT_VERIFIED')) &&
        unauthorizedHandler
      ) {
        unauthorizedHandler();
      }
      throw new ApiError(response.status, code, message, errObj.details || []);
    }

    return response.blob();
  },
};

export const resumeMatcherApi = {
  status: () => request('/resume-matcher/status'),
  analyze: (payload) =>
    request('/resume-matcher/analyze', { method: 'POST', body: payload }),
  listAnalyses: (params = {}) =>
    request(`/resume-matcher/analyses${buildQuery(params)}`),
  getAnalysis: (id) => request(`/resume-matcher/analyses/${id}`),
  deleteAnalysis: (id) =>
    request(`/resume-matcher/analyses/${id}`, { method: 'DELETE' }),
};

export const healthApi = {
  check: () => request('/health', { skipUnauthorizedHandler: true }),
};
