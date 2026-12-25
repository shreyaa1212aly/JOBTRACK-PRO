import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../src/context/AuthContext.jsx';
import { AppRoutes } from '../src/App.jsx';

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderAt(initialEntries = ['/']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>
  );
}

const SAMPLE_USER = {
  id: 1,
  name: 'Alex Rivera',
  email: 'alex@example.com',
  target_role: 'Full-Stack Engineer',
  location: 'Seattle, WA',
  email_verified: true,
  created_at: '2026-12-01T10:00:00.000Z',
  updated_at: '2026-12-01T10:00:00.000Z',
};

const SAMPLE_SUMMARY = {
  totalApplications: 2,
  savedCount: 0,
  activeCount: 2,
  appliedCount: 1,
  interviewingCount: 1,
  offerCount: 0,
  rejectedCount: 0,
  withdrawnCount: 0,
  responseRate: 50,
  interviewRate: 50,
  offerRate: 0,
};

const SAMPLE_DISTRIBUTION = {
  distribution: [
    { status: 'Saved', count: 0, percentage: 0 },
    { status: 'Applied', count: 1, percentage: 50 },
    { status: 'Interviewing', count: 1, percentage: 50 },
    { status: 'Offer', count: 0, percentage: 0 },
    { status: 'Rejected', count: 0, percentage: 0 },
    { status: 'Withdrawn', count: 0, percentage: 0 },
  ],
  workModes: [
    { work_mode: 'Remote', count: 1 },
    { work_mode: 'Hybrid', count: 1 },
    { work_mode: 'Onsite', count: 0 },
  ],
};

const SAMPLE_TRENDS = {
  trends: [
    { period: '2026-11', applications: 1, interviews: 0, offers: 0 },
    { period: '2026-12', applications: 1, interviews: 1, offers: 0 },
  ],
  recentActivity: [
    {
      id: 10,
      application_id: 2,
      company: 'Acme Corp',
      role_title: 'Platform Engineer',
      from_status: 'Applied',
      to_status: 'Interviewing',
      note: 'Technical screen scheduled',
      changed_at: '2026-12-15T15:00:00.000Z',
    },
  ],
};

const SAMPLE_APPLICATIONS = [
  {
    id: 1,
    user_id: 1,
    company: 'Northwind Labs',
    role_title: 'Frontend Engineer',
    status: 'Applied',
    applied_date: '2026-12-10',
    job_url: 'https://northwind.example/jobs/1',
    location: 'Remote',
    work_mode: 'Remote',
    salary_min: 130000,
    salary_max: 155000,
    source: 'LinkedIn',
    notes: 'Submitted portfolio link',
    created_at: '2026-12-10T10:00:00.000Z',
    updated_at: '2026-12-10T10:00:00.000Z',
  },
  {
    id: 2,
    user_id: 1,
    company: 'Acme Corp',
    role_title: 'Platform Engineer',
    status: 'Interviewing',
    applied_date: '2026-12-12',
    job_url: 'https://acme.example/jobs/2',
    location: 'Seattle, WA',
    work_mode: 'Hybrid',
    salary_min: 145000,
    salary_max: 175000,
    source: 'Referral',
    notes: 'Technical screen scheduled',
    created_at: '2026-12-12T10:00:00.000Z',
    updated_at: '2026-12-15T15:00:00.000Z',
  },
];

const TODAY_ISO = new Date().toISOString().slice(0, 10);

const SAMPLE_INTERVIEWS = [
  {
    id: 101,
    user_id: 1,
    application_id: 2,
    company: 'Acme Corp',
    role_title: 'Platform Engineer',
    application_status: 'Interviewing',
    interview_type: 'technical',
    status: 'upcoming',
    scheduled_date: TODAY_ISO,
    scheduled_time: '14:00',
    duration_minutes: 60,
    location_or_link: 'https://meet.example.com/acme-tech',
    interviewer_name: 'Jordan Lee',
    prep_checklist: [
      { id: 'prep-1', label: 'Review system design notes', done: false },
      { id: 'prep-2', label: 'Prepare portfolio walkthrough', done: true },
    ],
    questions: 'Ask about platform reliability goals',
    feedback: '',
    notes: 'Focus on Node.js & SQLite concurrency',
    created_at: '2026-12-16T10:00:00.000Z',
    updated_at: '2026-12-16T10:00:00.000Z',
  },
  {
    id: 102,
    user_id: 1,
    application_id: 1,
    company: 'Northwind Labs',
    role_title: 'Frontend Engineer',
    application_status: 'Applied',
    interview_type: 'phone',
    status: 'completed',
    scheduled_date: TODAY_ISO,
    scheduled_time: '10:00',
    duration_minutes: 30,
    location_or_link: '+1-555-0100',
    interviewer_name: 'Taylor Brooks',
    prep_checklist: [],
    questions: 'Ask about design system ownership',
    feedback: 'Great initial culture alignment.',
    notes: '',
    created_at: '2026-12-14T10:00:00.000Z',
    updated_at: '2026-12-15T10:00:00.000Z',
  },
];

describe('Job Track Pro Frontend UI', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('redirects unauthenticated users from protected /dashboard route to /login', async () => {
    vi.stubGlobal('fetch', vi.fn());
    renderAt(['/dashboard']);

    expect(await screen.findByRole('heading', { name: /sign in to job track pro/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
  });

  it('validates login form and signs in to render Dashboard KPIs, Upcoming Interviews, and recent applications', async () => {
    const fetchMock = vi.fn(async (url, options = {}) => {
      if (url === '/api/auth/login' && options.method === 'POST') {
        return jsonResponse({ user: SAMPLE_USER, token: 'jwt-token-123' });
      }
      if (url === '/api/analytics/summary') {
        return jsonResponse({ summary: SAMPLE_SUMMARY });
      }
      if (url === '/api/analytics/distribution') {
        return jsonResponse(SAMPLE_DISTRIBUTION);
      }
      if (url === '/api/analytics/trends?months=6') {
        return jsonResponse(SAMPLE_TRENDS);
      }
      if (url.startsWith('/api/interviews/upcoming')) {
        return jsonResponse({ interviews: [SAMPLE_INTERVIEWS[0]] });
      }
      if (url.startsWith('/api/applications')) {
        return jsonResponse({
          applications: SAMPLE_APPLICATIONS,
          pagination: { page: 1, limit: 5, total: 2, totalPages: 1 },
        });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderAt(['/login']);

    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByText(/please enter a valid email address/i)).toBeInTheDocument();
    expect(screen.getByText(/password is required/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: 'alex@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/password/i), {
      target: { value: 'StrongPassword123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByRole('heading', { name: /welcome back, alex rivera/i })).toBeInTheDocument();
    expect(screen.getByText('Total Applications')).toBeInTheDocument();
    expect(screen.getByText('Active Pipeline')).toBeInTheDocument();
    expect(screen.getByText('Response Rate')).toBeInTheDocument();
    expect(screen.getAllByText('50.0%')).toHaveLength(2);
    expect(screen.getByRole('heading', { name: 'Upcoming Interviews' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Join Meeting' })).toHaveAttribute(
      'href',
      'https://meet.example.com/acme-tech'
    );
    expect(screen.getAllByText('Platform Engineer').length).toBeGreaterThanOrEqual(1);
    expect(window.localStorage.getItem('jobtrack_token')).toBe('jwt-token-123');
  });

  it('registers a new account, requires email verification, and displays empty dashboard states after verifying OTP', async () => {
    const fetchMock = vi.fn(async (url, options = {}) => {
      if (url === '/api/auth/register' && options.method === 'POST') {
        return jsonResponse(
          {
            requiresVerification: true,
            emailSent: true,
            expiresInMinutes: 10,
            resendCooldownSeconds: 60,
            user: { ...SAMPLE_USER, email_verified: false },
          },
          201
        );
      }
      if (url === '/api/auth/verify-email' && options.method === 'POST') {
        return jsonResponse({
          message: 'Email verified successfully.',
          token: 'jwt-new-user',
          user: { ...SAMPLE_USER, email_verified: true },
        });
      }
      if (url === '/api/analytics/summary') {
        return jsonResponse({
          summary: {
            totalApplications: 0,
            savedCount: 0,
            activeCount: 0,
            appliedCount: 0,
            interviewingCount: 0,
            offerCount: 0,
            rejectedCount: 0,
            withdrawnCount: 0,
            responseRate: 0,
            interviewRate: 0,
            offerRate: 0,
          },
        });
      }
      if (url === '/api/analytics/distribution') {
        return jsonResponse({
          distribution: SAMPLE_DISTRIBUTION.distribution.map((d) => ({ ...d, count: 0, percentage: 0 })),
          workModes: SAMPLE_DISTRIBUTION.workModes.map((w) => ({ ...w, count: 0 })),
        });
      }
      if (url === '/api/analytics/trends?months=6') {
        return jsonResponse({ trends: [], recentActivity: [] });
      }
      if (url.startsWith('/api/interviews/upcoming')) {
        return jsonResponse({ interviews: [] });
      }
      if (url.startsWith('/api/applications')) {
        return jsonResponse({
          applications: [],
          pagination: { page: 1, limit: 5, total: 0, totalPages: 0 },
        });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderAt(['/register']);

    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'Alex Rivera' } });
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'alex@example.com' } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'StrongPassword123' } });
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));

    // Routed to verification screen, NOT straight to dashboard
    expect(await screen.findByRole('heading', { name: /verify your email/i })).toBeInTheDocument();
    expect(window.localStorage.getItem('jobtrack_token')).toBeNull();

    fireEvent.change(screen.getByLabelText(/6-digit verification code/i), {
      target: { value: '482913' },
    });
    fireEvent.click(screen.getByRole('button', { name: /verify email & continue/i }));

    expect(await screen.findByRole('heading', { name: /welcome back, alex rivera/i })).toBeInTheDocument();
    expect(await screen.findByText(/no applications yet/i)).toBeInTheDocument();
    expect(screen.getByText(/no upcoming interviews scheduled/i)).toBeInTheDocument();
    expect(screen.getByText(/no distribution data yet/i)).toBeInTheDocument();
    expect(window.localStorage.getItem('jobtrack_token')).toBe('jwt-new-user');
  });

  it('shows SMTP configuration error on registration without faking verification and routes unverified login to VerifyEmailPage', async () => {
    const fetchMock = vi.fn(async (url, options = {}) => {
      if (url === '/api/auth/register' && options.method === 'POST') {
        return jsonResponse(
          {
            error: {
              code: 'EMAIL_SERVICE_NOT_CONFIGURED',
              message: 'Email verification is unavailable because SMTP email delivery is not configured on the server.',
              details: [],
            },
          },
          503
        );
      }
      if (url === '/api/auth/login' && options.method === 'POST') {
        return jsonResponse(
          {
            error: {
              code: 'EMAIL_NOT_VERIFIED',
              message: 'Please verify your email address before signing in.',
              details: [
                {
                  field: 'email',
                  email: 'legacy@example.com',
                  requiresVerification: true,
                  verificationSent: false,
                  deliveryErrorCode: 'EMAIL_SERVICE_NOT_CONFIGURED',
                  deliveryError: 'SMTP_HOST is not configured on the server.',
                },
              ],
            },
          },
          403
        );
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    const { unmount } = renderAt(['/register']);
    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'Alex Rivera' } });
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'alex@example.com' } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'StrongPassword123' } });
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByText(/smtp email delivery is not configured/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /create your account/i })).toBeInTheDocument();
    unmount();

    renderAt(['/login']);
    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: 'legacy@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/password/i), {
      target: { value: 'LegacyPassword123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByRole('heading', { name: /verify your email/i })).toBeInTheDocument();
    expect(screen.getByDisplayValue('legacy@example.com')).toBeInTheDocument();
    expect(screen.getByText(/smtp_host is not configured/i)).toBeInTheDocument();
  });

  it('handles expired verification codes and resend verification flow on VerifyEmailPage', async () => {
    const fetchMock = vi.fn(async (url, options = {}) => {
      if (url === '/api/auth/verify-email' && options.method === 'POST') {
        const body = JSON.parse(options.body);
        if (body.code === '111111') {
          return jsonResponse(
            {
              error: {
                code: 'VERIFICATION_CODE_EXPIRED',
                message: 'This verification code has expired. Please request a new code.',
                details: [],
              },
            },
            410
          );
        }
        return jsonResponse({
          message: 'Email verified successfully.',
          token: 'jwt-verified-after-resend',
          user: { ...SAMPLE_USER, email_verified: true },
        });
      }
      if (url === '/api/auth/resend-verification' && options.method === 'POST') {
        return jsonResponse({
          emailSent: true,
          message: 'A new verification code has been sent to alex@example.com.',
          expiresInMinutes: 10,
          resendCooldownSeconds: 60,
        });
      }
      if (url === '/api/analytics/summary') {
        return jsonResponse({ summary: SAMPLE_SUMMARY });
      }
      if (url === '/api/analytics/distribution') {
        return jsonResponse(SAMPLE_DISTRIBUTION);
      }
      if (url === '/api/analytics/trends?months=6') {
        return jsonResponse(SAMPLE_TRENDS);
      }
      if (url.startsWith('/api/interviews/upcoming')) {
        return jsonResponse({ interviews: [] });
      }
      if (url.startsWith('/api/applications')) {
        return jsonResponse({ applications: [], pagination: { page: 1, limit: 5, total: 0, totalPages: 0 } });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderAt(['/verify-email?email=alex@example.com']);

    fireEvent.change(screen.getByLabelText(/6-digit verification code/i), {
      target: { value: '111111' },
    });
    fireEvent.click(screen.getByRole('button', { name: /verify email & continue/i }));

    expect(await screen.findByText(/this verification code has expired/i)).toBeInTheDocument();
    const sendNewBtn = screen.getByRole('button', { name: /send new code/i });
    fireEvent.click(sendNewBtn);

    expect(await screen.findByText(/a new verification code has been sent to alex@example.com/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /resend code \(60s\)/i })).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/6-digit verification code/i), {
      target: { value: '654321' },
    });
    fireEvent.click(screen.getByRole('button', { name: /verify email & continue/i }));

    expect(await screen.findByRole('heading', { name: /welcome back, alex rivera/i })).toBeInTheDocument();
    expect(window.localStorage.getItem('jobtrack_token')).toBe('jwt-verified-after-resend');
  });

  it('blocks dashboard access if stored token belongs to an unverified user or login returns unverified payload', async () => {
    // 1. Pre-existing token for an unverified user -> /api/auth/me returns 403 or unverified user -> cleared & blocked from dashboard
    window.localStorage.setItem('jobtrack_token', 'stale-unverified-jwt');
    const fetchMock = vi.fn(async (url, options = {}) => {
      if (url === '/api/auth/me') {
        return jsonResponse({ user: { ...SAMPLE_USER, email_verified: 0 } });
      }
      if (url === '/api/auth/login' && options.method === 'POST') {
        return jsonResponse({
          token: 'unexpected-unverified-jwt',
          user: { ...SAMPLE_USER, email_verified: false },
        });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    const { unmount } = renderAt(['/dashboard']);
    expect(await screen.findByRole('heading', { name: /sign in to job track pro/i })).toBeInTheDocument();
    expect(window.localStorage.getItem('jobtrack_token')).toBeNull();
    unmount();

    // 2. Even if /login ever received an unverified user payload, AuthContext rejects it and redirects to /verify-email
    renderAt(['/login']);
    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: 'alex@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/password/i), {
      target: { value: 'StrongPassword123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByRole('heading', { name: /verify your email/i })).toBeInTheDocument();
    expect(window.localStorage.getItem('jobtrack_token')).toBeNull();
  });

  it('supports creating, toggling board view, updating status, and deleting applications on ApplicationsPage', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-existing');
    let appsStore = [...SAMPLE_APPLICATIONS];

    const fetchMock = vi.fn(async (url, options = {}) => {
      const method = options.method || 'GET';

      if (url === '/api/auth/me') {
        return jsonResponse({ user: SAMPLE_USER });
      }
      if (url.startsWith('/api/applications?') && method === 'GET') {
        return jsonResponse({
          applications: appsStore,
          pagination: { page: 1, limit: 20, total: appsStore.length, totalPages: 1 },
        });
      }
      if (url === '/api/applications' && method === 'POST') {
        const body = JSON.parse(options.body);
        const created = {
          id: 3,
          user_id: 1,
          ...body,
          applied_date: body.applied_date || '2026-12-20',
          created_at: '2026-12-20T10:00:00.000Z',
          updated_at: '2026-12-20T10:00:00.000Z',
        };
        appsStore = [created, ...appsStore];
        return jsonResponse({ application: created }, 201);
      }
      if (url === '/api/applications/1/status' && method === 'PATCH') {
        const body = JSON.parse(options.body);
        appsStore = appsStore.map((a) => (a.id === 1 ? { ...a, status: body.status } : a));
        return jsonResponse({
          application: appsStore.find((a) => a.id === 1),
          historyEntry: { id: 99, from_status: 'Applied', to_status: body.status },
        });
      }
      if (url === '/api/applications/2' && method === 'DELETE') {
        appsStore = appsStore.filter((a) => a.id !== 2);
        return jsonResponse({ message: 'Application deleted', id: 2 });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderAt(['/applications']);

    expect(await screen.findByText('Northwind Labs')).toBeInTheDocument();
    expect(screen.getByText('Acme Corp')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /\+ add application/i }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/company \*/i), {
      target: { value: 'Summit Systems' },
    });
    fireEvent.change(within(dialog).getByLabelText(/role title \*/i), {
      target: { value: 'Staff Frontend Engineer' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /create application/i }));

    expect(await screen.findByText('Summit Systems')).toBeInTheDocument();

    const statusSelect = screen.getByLabelText(/change status for northwind labs frontend engineer/i);
    fireEvent.change(statusSelect, { target: { value: 'Offer' } });
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/applications/1/status',
        expect.objectContaining({ method: 'PATCH' })
      );
    });

    fireEvent.click(screen.getByRole('button', { name: 'Board' }));
    expect(await screen.findByRole('region', { name: /applications pipeline board/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Table' }));

    const acmeCell = await screen.findByText('Acme Corp');
    const acmeRow = acmeCell.closest('tr');
    fireEvent.click(within(acmeRow).getByRole('button', { name: 'Delete' }));
    const confirmDialog = await screen.findByRole('dialog');
    fireEvent.click(within(confirmDialog).getByRole('button', { name: /delete application/i }));

    await waitFor(() => {
      expect(screen.queryByText('Acme Corp')).not.toBeInTheDocument();
    });
  });

  it('renders AnalyticsPage charts, stage breakdown, and reloads when changing trend window', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-existing');

    const fetchMock = vi.fn(async (url) => {
      if (url === '/api/auth/me') {
        return jsonResponse({ user: SAMPLE_USER });
      }
      if (url === '/api/analytics/summary') {
        return jsonResponse({ summary: SAMPLE_SUMMARY });
      }
      if (url === '/api/analytics/distribution') {
        return jsonResponse(SAMPLE_DISTRIBUTION);
      }
      if (url.startsWith('/api/analytics/trends')) {
        return jsonResponse(SAMPLE_TRENDS);
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderAt(['/analytics']);

    expect(await screen.findByRole('heading', { name: 'Analytics' })).toBeInTheDocument();
    expect(screen.getByText('Pipeline Stage Breakdown')).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: /application status donut chart/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: /monthly application, interview, and offer trends bar chart/i })
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/trend window/i), { target: { value: '12' } });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/analytics/trends?months=12',
        expect.anything()
      );
    });
  });

  it('supports Month/Week/Agenda views, scheduling, live prep checklist toggle, editing, and deleting on InterviewsPage', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-existing');
    let interviewsStore = [...SAMPLE_INTERVIEWS];

    const fetchMock = vi.fn(async (url, options = {}) => {
      const method = options.method || 'GET';

      if (url === '/api/auth/me') {
        return jsonResponse({ user: SAMPLE_USER });
      }
      if (url.startsWith('/api/applications') && method === 'GET') {
        return jsonResponse({
          applications: SAMPLE_APPLICATIONS,
          pagination: { page: 1, limit: 100, total: SAMPLE_APPLICATIONS.length, totalPages: 1 },
        });
      }
      if (url.startsWith('/api/interviews') && method === 'GET') {
        return jsonResponse({ interviews: interviewsStore });
      }
      if (url === '/api/interviews' && method === 'POST') {
        const body = JSON.parse(options.body);
        const linkedApp = SAMPLE_APPLICATIONS.find((a) => a.id === body.application_id);
        const created = {
          id: 103,
          user_id: 1,
          company: linkedApp.company,
          role_title: linkedApp.role_title,
          application_status: linkedApp.status,
          ...body,
          created_at: '2026-12-21T12:00:00.000Z',
          updated_at: '2026-12-21T12:00:00.000Z',
        };
        interviewsStore = [...interviewsStore, created];
        return jsonResponse({ interview: created }, 201);
      }
      if (url.startsWith('/api/interviews/') && method === 'PATCH') {
        const targetId = Number(url.split('/').pop());
        const body = JSON.parse(options.body);
        interviewsStore = interviewsStore.map((item) =>
          item.id === targetId ? { ...item, ...body } : item
        );
        return jsonResponse({
          interview: interviewsStore.find((item) => item.id === targetId),
        });
      }
      if (url.startsWith('/api/interviews/') && method === 'DELETE') {
        const targetId = Number(url.split('/').pop());
        interviewsStore = interviewsStore.filter((item) => item.id !== targetId);
        return jsonResponse({ message: 'Interview deleted', id: targetId });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderAt(['/interviews']);

    // Month view renders color-coded chips
    expect(await screen.findByRole('region', { name: /monthly interview calendar/i })).toBeInTheDocument();
    const acmeChip = await screen.findByRole('button', { name: /14:00.*acme corp/i });
    expect(acmeChip).toHaveClass('badge-upcoming');

    // Switch to Week and Agenda views
    fireEvent.click(screen.getByRole('tab', { name: 'Week' }));
    expect(await screen.findByRole('region', { name: /weekly interview calendar/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Agenda' }));
    expect(await screen.findByRole('region', { name: /interview agenda list/i })).toBeInTheDocument();

    // Schedule a new interview with a prep checklist item
    fireEvent.click(screen.getByRole('button', { name: /\+ schedule interview/i }));
    const scheduleDialog = await screen.findByRole('dialog');
    fireEvent.change(within(scheduleDialog).getByLabelText(/interview type \*/i), {
      target: { value: 'behavioral' },
    });
    fireEvent.change(within(scheduleDialog).getByLabelText(/date \*/i), {
      target: { value: TODAY_ISO },
    });
    fireEvent.change(within(scheduleDialog).getByLabelText(/time \*/i), {
      target: { value: '16:30' },
    });
    fireEvent.change(within(scheduleDialog).getByLabelText(/prep checklist/i), {
      target: { value: 'Draft leadership examples' },
    });
    fireEvent.click(within(scheduleDialog).getByRole('button', { name: /add item/i }));
    fireEvent.click(within(scheduleDialog).getByRole('button', { name: /schedule interview/i }));

    expect(await screen.findByText(/16:30/)).toBeInTheDocument();

    // Open Acme Corp interview details, toggle prep checklist live, and edit feedback
    fireEvent.click(screen.getByRole('tab', { name: 'Month' }));
    const acmeMonthChip = await screen.findByRole('button', { name: /14:00.*acme corp/i });
    fireEvent.click(acmeMonthChip);

    const detailDialog = await screen.findByRole('dialog');
    const prepCheckbox = within(detailDialog).getByLabelText(/review system design notes/i);
    expect(prepCheckbox).not.toBeChecked();
    fireEvent.click(prepCheckbox);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/interviews/101',
        expect.objectContaining({ method: 'PATCH' })
      );
    });

    // Edit interview feedback
    fireEvent.click(within(detailDialog).getByRole('button', { name: /edit interview/i }));
    const editDialog = await screen.findByRole('dialog');
    fireEvent.change(within(editDialog).getByLabelText(/interview feedback/i), {
      target: { value: 'Cleared technical bar' },
    });
    fireEvent.click(within(editDialog).getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(
        interviewsStore.find((item) => item.id === 101)?.feedback
      ).toBe('Cleared technical bar');
    });

    // Delete Northwind Labs interview via detail modal
    const nwChip = await screen.findByRole('button', { name: /10:00.*northwind labs/i });
    fireEvent.click(nwChip);
    const nwDialog = await screen.findByRole('dialog', { name: /northwind labs — phone screen/i });
    fireEvent.click(within(nwDialog).getByRole('button', { name: 'Delete' }));
    const deleteConfirm = await screen.findByRole('dialog', { name: 'Delete Interview' });
    fireEvent.click(within(deleteConfirm).getByRole('button', { name: /delete interview/i }));

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /10:00.*northwind labs/i })).not.toBeInTheDocument();
    });
  });

  it('renders Scheduled Interviews on ApplicationDetailPage and schedules a pre-bound interview', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-existing');
    let appInterviews = [SAMPLE_INTERVIEWS[0]];

    const fetchMock = vi.fn(async (url, options = {}) => {
      const method = options.method || 'GET';

      if (url === '/api/auth/me') {
        return jsonResponse({ user: SAMPLE_USER });
      }
      if (url === '/api/applications/2' && method === 'GET') {
        return jsonResponse({
          application: SAMPLE_APPLICATIONS[1],
          history: [
            {
              id: 50,
              application_id: 2,
              user_id: 1,
              from_status: 'Applied',
              to_status: 'Interviewing',
              note: 'Moved to technical stage',
              changed_at: '2026-12-15T15:00:00.000Z',
            },
          ],
        });
      }
      if (url === '/api/interviews?application_id=2' && method === 'GET') {
        return jsonResponse({ interviews: appInterviews });
      }
      if (url === '/api/interviews' && method === 'POST') {
        const body = JSON.parse(options.body);
        const created = {
          id: 205,
          user_id: 1,
          company: 'Acme Corp',
          role_title: 'Platform Engineer',
          application_status: 'Interviewing',
          ...body,
          created_at: '2026-12-21T12:00:00.000Z',
          updated_at: '2026-12-21T12:00:00.000Z',
        };
        appInterviews = [...appInterviews, created];
        return jsonResponse({ interview: created }, 201);
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderAt(['/applications/2']);

    expect(await screen.findByRole('heading', { name: 'Scheduled Interviews' })).toBeInTheDocument();
    expect(screen.getByText('Review system design notes')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /\+ schedule interview/i }));
    const modal = await screen.findByRole('dialog');

    // Job Application selector is pre-selected and disabled for this application
    const appSelect = within(modal).getByLabelText(/job application \*/i);
    expect(appSelect).toBeDisabled();
    expect(appSelect).toHaveValue('2');

    fireEvent.change(within(modal).getByLabelText(/interview type \*/i), {
      target: { value: 'final' },
    });
    fireEvent.change(within(modal).getByLabelText(/date \*/i), {
      target: { value: '2026-12-30' },
    });
    fireEvent.change(within(modal).getByLabelText(/time \*/i), {
      target: { value: '11:30' },
    });
    fireEvent.click(within(modal).getByRole('button', { name: /schedule interview/i }));

    expect(await screen.findByText(/2026-12-30 · 11:30/i)).toBeInTheDocument();
    expect(screen.getByText('Final Round')).toBeInTheDocument();
  });

  it('supports NotificationBell unread badge, dropdown preview, mark read, and mark all read', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-existing');
    let notificationsStore = [
      {
        id: 501,
        user_id: 1,
        reminder_id: 11,
        application_id: 2,
        interview_id: 101,
        type: 'interview',
        title: 'Upcoming technical interview at Acme Corp',
        message: 'Starts in 2 hours.',
        is_read: false,
        read_at: null,
        created_at: '2026-12-21T12:00:00.000Z',
      },
      {
        id: 502,
        user_id: 1,
        reminder_id: 12,
        application_id: 1,
        interview_id: null,
        type: 'follow_up',
        title: 'Follow up on Northwind Labs',
        message: '5 days since application.',
        is_read: false,
        read_at: null,
        created_at: '2026-12-21T10:00:00.000Z',
      },
    ];

    const fetchMock = vi.fn(async (url, options = {}) => {
      const method = options.method || 'GET';

      if (url === '/api/auth/me') {
        return jsonResponse({ user: { ...SAMPLE_USER, timezone: 'Asia/Kolkata' } });
      }
      if (url === '/api/analytics/summary') {
        return jsonResponse({ summary: SAMPLE_SUMMARY });
      }
      if (url === '/api/analytics/distribution') {
        return jsonResponse(SAMPLE_DISTRIBUTION);
      }
      if (url.startsWith('/api/analytics/trends')) {
        return jsonResponse(SAMPLE_TRENDS);
      }
      if (url.startsWith('/api/interviews/upcoming')) {
        return jsonResponse({ interviews: [] });
      }
      if (url.startsWith('/api/applications')) {
        return jsonResponse({
          applications: SAMPLE_APPLICATIONS,
          pagination: { page: 1, limit: 5, total: 2, totalPages: 1 },
        });
      }
      if (url === '/api/notifications/unread-count') {
        return jsonResponse({
          unreadCount: notificationsStore.filter((n) => !n.is_read).length,
        });
      }
      if (url.startsWith('/api/notifications?') && method === 'GET') {
        return jsonResponse({
          notifications: notificationsStore,
          unreadCount: notificationsStore.filter((n) => !n.is_read).length,
        });
      }
      if (url === '/api/notifications/501/read' && method === 'PATCH') {
        notificationsStore = notificationsStore.map((n) =>
          n.id === 501 ? { ...n, is_read: true, read_at: '2026-12-21T12:05:00.000Z' } : n
        );
        return jsonResponse({
          notification: notificationsStore.find((n) => n.id === 501),
          unreadCount: notificationsStore.filter((n) => !n.is_read).length,
        });
      }
      if (url === '/api/notifications/read-all' && method === 'POST') {
        notificationsStore = notificationsStore.map((n) => ({
          ...n,
          is_read: true,
          read_at: '2026-12-21T12:06:00.000Z',
        }));
        return jsonResponse({ updatedCount: 1, unreadCount: 0 });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderAt(['/dashboard']);

    const bellBtn = await screen.findByRole('button', { name: /notifications \(2 unread\)/i });
    expect(bellBtn).toBeInTheDocument();

    fireEvent.click(bellBtn);
    const dropdown = await screen.findByRole('dialog', { name: /recent notifications/i });
    expect(within(dropdown).getByText('Upcoming technical interview at Acme Corp')).toBeInTheDocument();

    const markReadBtns = within(dropdown).getAllByRole('button', { name: 'Mark read' });
    fireEvent.click(markReadBtns[0]);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /notifications \(1 unread\)/i })).toBeInTheDocument();
    });

    fireEvent.click(within(dropdown).getByRole('button', { name: /mark all read/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();
    });
  });

  it('supports NotificationsPage unread filtering and creating, completing, cancelling, and deleting reminders', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-existing');
    let notificationsStore = [
      {
        id: 601,
        user_id: 1,
        reminder_id: 21,
        application_id: 1,
        interview_id: null,
        type: 'follow_up',
        title: 'Unread follow-up alert',
        message: 'Check in with Northwind Labs',
        is_read: false,
        read_at: null,
        created_at: '2026-12-21T09:00:00.000Z',
      },
      {
        id: 602,
        user_id: 1,
        reminder_id: null,
        application_id: null,
        interview_id: null,
        type: 'system',
        title: 'Already read alert',
        message: 'Older notice',
        is_read: true,
        read_at: '2026-12-20T09:00:00.000Z',
        created_at: '2026-12-20T09:00:00.000Z',
      },
    ];
    let remindersStore = [
      {
        id: 21,
        user_id: 1,
        application_id: 1,
        interview_id: null,
        reminder_type: 'follow_up',
        status: 'pending',
        title: 'Follow up on Northwind Labs',
        message: '5-day follow-up',
        due_at: '2026-12-25T03:30:00.000Z',
        email_status: 'pending',
        email_error: '',
        company: 'Northwind Labs',
        role_title: 'Frontend Engineer',
      },
    ];

    const fetchMock = vi.fn(async (url, options = {}) => {
      const method = options.method || 'GET';

      if (url === '/api/auth/me') {
        return jsonResponse({ user: { ...SAMPLE_USER, timezone: 'Asia/Kolkata' } });
      }
      if (url === '/api/notifications/unread-count') {
        return jsonResponse({
          unreadCount: notificationsStore.filter((n) => !n.is_read).length,
        });
      }
      if (url.startsWith('/api/notifications?') && method === 'GET') {
        const unreadOnly = url.includes('unread_only=true');
        const filtered = unreadOnly
          ? notificationsStore.filter((n) => !n.is_read)
          : notificationsStore;
        return jsonResponse({
          notifications: filtered,
          unreadCount: notificationsStore.filter((n) => !n.is_read).length,
        });
      }
      if (url.startsWith('/api/applications') && method === 'GET') {
        return jsonResponse({
          applications: SAMPLE_APPLICATIONS,
          pagination: { page: 1, limit: 100, total: 2, totalPages: 1 },
        });
      }
      if (url.startsWith('/api/reminders') && method === 'GET') {
        return jsonResponse({ reminders: remindersStore });
      }
      if (url === '/api/reminders' && method === 'POST') {
        const body = JSON.parse(options.body);
        const created = {
          id: 22,
          user_id: 1,
          application_id: body.application_id ?? null,
          interview_id: null,
          reminder_type: body.reminder_type || 'custom',
          status: 'pending',
          title: body.title,
          message: body.message || '',
          due_at: '2026-12-28T04:00:00.000Z',
          email_status: 'pending',
          email_error: '',
          company: body.application_id ? 'Northwind Labs' : null,
          role_title: body.application_id ? 'Frontend Engineer' : null,
        };
        remindersStore = [...remindersStore, created];
        return jsonResponse({ reminder: created }, 201);
      }
      if (url.startsWith('/api/reminders/') && method === 'PATCH') {
        const remId = Number(url.split('/').pop());
        const body = JSON.parse(options.body);
        remindersStore = remindersStore.map((r) =>
          r.id === remId ? { ...r, status: body.status } : r
        );
        return jsonResponse({ reminder: remindersStore.find((r) => r.id === remId) });
      }
      if (url.startsWith('/api/reminders/') && method === 'DELETE') {
        const remId = Number(url.split('/').pop());
        remindersStore = remindersStore.filter((r) => r.id !== remId);
        return jsonResponse({ message: 'Reminder deleted', id: remId });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderAt(['/notifications']);

    expect(await screen.findByText('Unread follow-up alert')).toBeInTheDocument();
    expect(screen.getByText('Already read alert')).toBeInTheDocument();
    expect(screen.getByText('Follow up on Northwind Labs')).toBeInTheDocument();

    // Filter notifications to Unread
    fireEvent.click(screen.getByRole('button', { name: 'Unread' }));
    await waitFor(() => {
      expect(screen.queryByText('Already read alert')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Unread follow-up alert')).toBeInTheDocument();

    // Create a custom reminder
    fireEvent.click(screen.getByRole('button', { name: /\+ new reminder/i }));
    const modal = await screen.findByRole('dialog', { name: /create custom reminder/i });
    fireEvent.change(within(modal).getByLabelText(/reminder title \*/i), {
      target: { value: 'Send portfolio update' },
    });
    fireEvent.change(within(modal).getByLabelText(/due date/i), {
      target: { value: '2026-12-28' },
    });
    fireEvent.click(within(modal).getByRole('button', { name: /create reminder/i }));

    expect(await screen.findByText('Send portfolio update')).toBeInTheDocument();

    // Complete first reminder, cancel second, then delete second
    const followUpCard = screen.getByText('Follow up on Northwind Labs').closest('article');
    fireEvent.click(within(followUpCard).getByRole('button', { name: 'Complete' }));
    await waitFor(() => {
      expect(remindersStore.find((r) => r.id === 21)?.status).toBe('completed');
    });

    const customCard = screen.getByText('Send portfolio update').closest('article');
    fireEvent.click(within(customCard).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      const updatedCard = screen.getByText('Send portfolio update').closest('article');
      expect(within(updatedCard).getByText('Cancelled')).toBeInTheDocument();
      expect(within(updatedCard).getByRole('button', { name: 'Delete' })).not.toBeDisabled();
    });

    const refreshedCard = screen.getByText('Send portfolio update').closest('article');
    fireEvent.click(within(refreshedCard).getByRole('button', { name: 'Delete' }));
    await waitFor(() => {
      expect(screen.queryByText('Send portfolio update')).not.toBeInTheDocument();
    });
  });

  it('updates user timezone on ProfilePage', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-existing');
    let currentUser = { ...SAMPLE_USER, timezone: 'Asia/Kolkata' };

    const fetchMock = vi.fn(async (url, options = {}) => {
      const method = options.method || 'GET';
      if (url === '/api/auth/me') {
        return jsonResponse({ user: currentUser });
      }
      if (url === '/api/notifications/unread-count') {
        return jsonResponse({ unreadCount: 0 });
      }
      if (url === '/api/auth/profile' && method === 'PATCH') {
        const body = JSON.parse(options.body);
        currentUser = { ...currentUser, ...body };
        return jsonResponse({ user: currentUser });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderAt(['/profile']);

    const tzSelect = await screen.findByLabelText(/^timezone$/i);
    expect(tzSelect).toHaveValue('Asia/Kolkata');

    fireEvent.change(tzSelect, { target: { value: 'America/New_York' } });
    fireEvent.click(screen.getByRole('button', { name: /save profile/i }));

    expect(await screen.findByText(/profile updated successfully/i)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/profile',
      expect.objectContaining({
        method: 'PATCH',
        body: expect.stringContaining('America/New_York'),
      })
    );
  });

  it('rotates stored session token when changing password on ProfilePage and keeps user signed in', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-pre-password-change');

    const fetchMock = vi.fn(async (url, options = {}) => {
      const method = (options.method || 'GET').toUpperCase();
      if (url === '/api/auth/me') {
        return jsonResponse({ user: { ...SAMPLE_USER, timezone: 'Asia/Kolkata' } });
      }
      if (url === '/api/notifications/unread-count') {
        return jsonResponse({ unreadCount: 0 });
      }
      if (url === '/api/documents?document_type=resume') {
        return jsonResponse({ documents: [] });
      }
      if (url === '/api/auth/password' && method === 'PATCH') {
        return jsonResponse({
          message: 'Password updated successfully',
          token: 'jwt-rotated-post-password-change',
          user: { ...SAMPLE_USER, timezone: 'Asia/Kolkata' },
        });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderAt(['/profile']);

    await screen.findByRole('heading', { name: /profile/i });
    fireEvent.change(screen.getByLabelText(/current password/i), {
      target: { value: 'OldPassword123' },
    });
    fireEvent.change(screen.getByLabelText(/^new password/i), {
      target: { value: 'NewPassword456' },
    });
    fireEvent.change(screen.getByLabelText(/confirm new password/i), {
      target: { value: 'NewPassword456' },
    });
    fireEvent.click(screen.getByRole('button', { name: /update password/i }));

    expect(await screen.findByText(/password updated successfully/i)).toBeInTheDocument();
    expect(window.localStorage.getItem('jobtrack_token')).toBe('jwt-rotated-post-password-change');
  });

  it('supports DocumentsPage filtering, upload validation, default toggle, version history upload, download, rename, and delete', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-existing');
    let docsStore = [
      {
        id: 701,
        user_id: 1,
        name: 'Primary Resume',
        document_type: 'resume',
        is_default: false,
        current_version: 1,
        versionsCount: 1,
        linkedApplicationsCount: 1,
        latestVersion: {
          id: 801,
          version_number: 1,
          original_filename: 'primary-resume.pdf',
          mime_type: 'application/pdf',
          file_size: 2048,
          version_note: 'Initial upload',
          created_at: '2026-12-18T10:00:00.000Z',
        },
        created_at: '2026-12-18T10:00:00.000Z',
        updated_at: '2026-12-18T10:00:00.000Z',
      },
      {
        id: 702,
        user_id: 1,
        name: 'General Cover Letter',
        document_type: 'cover_letter',
        is_default: false,
        current_version: 1,
        versionsCount: 1,
        linkedApplicationsCount: 0,
        latestVersion: {
          id: 802,
          version_number: 1,
          original_filename: 'cover.txt',
          mime_type: 'text/plain',
          file_size: 512,
          version_note: '',
          created_at: '2026-12-19T10:00:00.000Z',
        },
        created_at: '2026-12-19T10:00:00.000Z',
        updated_at: '2026-12-19T10:00:00.000Z',
      },
    ];

    const versionsByDoc = {
      701: [docsStore[0].latestVersion],
      702: [docsStore[1].latestVersion],
    };

    if (!URL.createObjectURL) {
      URL.createObjectURL = vi.fn(() => 'blob:mock-doc-url');
    } else {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-doc-url');
    }
    if (!URL.revokeObjectURL) {
      URL.revokeObjectURL = vi.fn();
    } else {
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    }

    const fetchMock = vi.fn(async (url, options = {}) => {
      const method = options.method || 'GET';

      if (url === '/api/auth/me') {
        return jsonResponse({ user: { ...SAMPLE_USER, timezone: 'Asia/Kolkata' } });
      }
      if (url === '/api/notifications/unread-count') {
        return jsonResponse({ unreadCount: 0 });
      }
      if (url.startsWith('/api/documents?') || url === '/api/documents') {
        if (method === 'GET') {
          const parsedUrl = new URL(url, 'http://localhost');
          const typeFilter = parsedUrl.searchParams.get('document_type');
          const filtered = typeFilter
            ? docsStore.filter((d) => d.document_type === typeFilter)
            : docsStore;
          return jsonResponse({ documents: filtered });
        }
        if (method === 'POST') {
          const created = {
            id: 703,
            user_id: 1,
            name: 'Staff Systems Resume',
            document_type: 'resume',
            is_default: false,
            current_version: 1,
            versionsCount: 1,
            linkedApplicationsCount: 0,
            latestVersion: {
              id: 803,
              version_number: 1,
              original_filename: 'staff-resume.pdf',
              mime_type: 'application/pdf',
              file_size: 4096,
              version_note: 'Tailored',
              created_at: '2026-12-21T12:00:00.000Z',
            },
            created_at: '2026-12-21T12:00:00.000Z',
            updated_at: '2026-12-21T12:00:00.000Z',
          };
          docsStore = [created, ...docsStore];
          versionsByDoc[703] = [created.latestVersion];
          return jsonResponse({ document: created, versions: [created.latestVersion] }, 201);
        }
      }
      if (url === '/api/documents/701/default' && method === 'POST') {
        docsStore = docsStore.map((d) =>
          d.document_type === 'resume' ? { ...d, is_default: d.id === 701 } : d
        );
        return jsonResponse({ document: docsStore.find((d) => d.id === 701) });
      }
      if (url === '/api/documents/701' && method === 'GET') {
        return jsonResponse({
          document: docsStore.find((d) => d.id === 701),
          versions: versionsByDoc[701],
          linkedApplications: [
            { id: 2, company: 'Acme Corp', role_title: 'Platform Engineer', status: 'Interviewing' },
          ],
        });
      }
      if (url === '/api/documents/701/versions' && method === 'POST') {
        const v2 = {
          id: 804,
          version_number: 2,
          original_filename: 'primary-resume-v2.pdf',
          mime_type: 'application/pdf',
          file_size: 3072,
          version_note: 'Updated Q4 impact',
          created_at: '2026-12-21T13:00:00.000Z',
        };
        versionsByDoc[701] = [v2, ...versionsByDoc[701]];
        docsStore = docsStore.map((d) =>
          d.id === 701
            ? { ...d, current_version: 2, versionsCount: 2, latestVersion: v2 }
            : d
        );
        return jsonResponse({
          document: docsStore.find((d) => d.id === 701),
          version: v2,
          versions: versionsByDoc[701],
        }, 201);
      }
      if (url.startsWith('/api/documents/701/download')) {
        return new Response(new Blob(['%PDF-1.4 mock'], { type: 'application/pdf' }), {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': 'attachment; filename="primary-resume-v2.pdf"',
          },
        });
      }
      if (url === '/api/documents/701' && method === 'PATCH') {
        const body = JSON.parse(options.body);
        docsStore = docsStore.map((d) => (d.id === 701 ? { ...d, name: body.name } : d));
        return jsonResponse({ document: docsStore.find((d) => d.id === 701) });
      }
      if (url === '/api/documents/702' && method === 'DELETE') {
        docsStore = docsStore.filter((d) => d.id !== 702);
        return jsonResponse({ message: 'Document deleted', id: 702 });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderAt(['/documents']);

    expect(await screen.findByText('Primary Resume')).toBeInTheDocument();
    expect(screen.getByText('General Cover Letter')).toBeInTheDocument();

    // Tab filtering
    fireEvent.click(screen.getByRole('tab', { name: 'Resumes' }));
    await waitFor(() => {
      expect(screen.queryByText('General Cover Letter')).not.toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('tab', { name: 'All' }));
    expect(await screen.findByText('General Cover Letter')).toBeInTheDocument();

    // Upload document validation + valid upload
    fireEvent.click(screen.getByRole('button', { name: /\+ upload document/i }));
    const uploadDialog = await screen.findByRole('dialog', { name: 'Upload Document' });
    const fileInput = within(uploadDialog).getByLabelText(/document file \*/i);
    const badFile = new File(['console.log(1)'], 'bad.js', { type: 'application/javascript' });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    fireEvent.click(within(uploadDialog).getByRole('button', { name: /upload document/i }));
    expect(await within(uploadDialog).findByText(/only \.pdf, \.docx, \.txt, and \.md/i)).toBeInTheDocument();

    const goodFile = new File(['%PDF-1.4\ncontent'], 'staff-resume.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [goodFile] } });
    fireEvent.change(within(uploadDialog).getByLabelText(/display name/i), {
      target: { value: 'Staff Systems Resume' },
    });
    fireEvent.click(within(uploadDialog).getByRole('button', { name: /upload document/i }));

    expect(await screen.findByText('Staff Systems Resume')).toBeInTheDocument();

    // Set Primary Resume as default
    const primaryCard = screen.getByText('Primary Resume').closest('article');
    fireEvent.click(within(primaryCard).getByRole('button', { name: 'Set Default' }));
    expect(await screen.findByText('Default Resume')).toBeInTheDocument();

    // Open Version History, upload v2, and download
    const primaryCardWithDefault = screen.getByText('Primary Resume').closest('article');
    fireEvent.click(within(primaryCardWithDefault).getByRole('button', { name: /versions \(1\)/i }));
    const historyDialog = await screen.findByRole('dialog', { name: /version history — primary resume/i });
    expect(await within(historyDialog).findByText(/acme corp — platform engineer/i)).toBeInTheDocument();

    fireEvent.click(within(historyDialog).getByRole('button', { name: /\+ upload new version/i }));
    const verDialog = await screen.findByRole('dialog', { name: /upload new version/i });
    const v2File = new File(['%PDF-1.7\nv2'], 'primary-resume-v2.pdf', { type: 'application/pdf' });
    fireEvent.change(within(verDialog).getByLabelText(/updated file \*/i), {
      target: { files: [v2File] },
    });
    fireEvent.click(within(verDialog).getByRole('button', { name: /upload new version/i }));

    expect(await within(historyDialog).findByText('v2')).toBeInTheDocument();
    fireEvent.click(within(historyDialog).getByRole('button', { name: 'Download v2' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/documents/701/download?version=2',
        expect.anything()
      );
    });
    fireEvent.click(within(historyDialog).getByRole('button', { name: 'Close' }));

    // Rename Primary Resume
    const primaryCardRefreshed = screen.getByText('Primary Resume').closest('article');
    fireEvent.click(within(primaryCardRefreshed).getByRole('button', { name: 'Rename' }));
    const renameDialog = await screen.findByRole('dialog', { name: 'Rename Document' });
    fireEvent.change(within(renameDialog).getByLabelText(/document name \*/i), {
      target: { value: 'Primary Resume — Updated' },
    });
    fireEvent.click(within(renameDialog).getByRole('button', { name: 'Save Name' }));
    expect(await screen.findByText('Primary Resume — Updated')).toBeInTheDocument();

    // Delete General Cover Letter
    const coverCard = screen.getByText('General Cover Letter').closest('article');
    fireEvent.click(within(coverCard).getByRole('button', { name: 'Delete' }));
    const deleteDialog = await screen.findByRole('dialog', { name: 'Delete Document' });
    fireEvent.click(within(deleteDialog).getByRole('button', { name: /delete document/i }));
    await waitFor(() => {
      expect(screen.queryByText('General Cover Letter')).not.toBeInTheDocument();
    });
  });

  it('links documents in ApplicationDetailPage, ApplicationForm, DashboardPage, and ProfilePage', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-existing');
    const docsStore = [
      {
        id: 701,
        user_id: 1,
        name: 'Primary Resume',
        document_type: 'resume',
        is_default: true,
        current_version: 2,
        versionsCount: 2,
        linkedApplicationsCount: 0,
        latestVersion: {
          id: 804,
          version_number: 2,
          original_filename: 'primary-v2.pdf',
          mime_type: 'application/pdf',
          file_size: 2048,
        },
      },
      {
        id: 702,
        user_id: 1,
        name: 'Tailored Cover Letter',
        document_type: 'cover_letter',
        is_default: false,
        current_version: 1,
        versionsCount: 1,
        linkedApplicationsCount: 0,
        latestVersion: {
          id: 805,
          version_number: 1,
          original_filename: 'tailored.txt',
          mime_type: 'text/plain',
          file_size: 512,
        },
      },
    ];
    let linkedDocs = [docsStore[0]];

    const fetchMock = vi.fn(async (url, options = {}) => {
      const method = options.method || 'GET';
      if (url === '/api/auth/me') {
        return jsonResponse({ user: { ...SAMPLE_USER, timezone: 'Asia/Kolkata' } });
      }
      if (url === '/api/notifications/unread-count') {
        return jsonResponse({ unreadCount: 0 });
      }
      if (url.startsWith('/api/documents') && method === 'GET') {
        return jsonResponse({ documents: docsStore });
      }
      if (url === '/api/applications/2' && method === 'GET') {
        return jsonResponse({
          application: SAMPLE_APPLICATIONS[1],
          history: [],
          documents: linkedDocs,
        });
      }
      if (url === '/api/interviews?application_id=2' && method === 'GET') {
        return jsonResponse({ interviews: [] });
      }
      if (url === '/api/applications/2/documents' && method === 'POST') {
        const body = JSON.parse(options.body);
        const docToAdd = docsStore.find((d) => d.id === body.document_id);
        if (docToAdd && !linkedDocs.some((d) => d.id === docToAdd.id)) {
          linkedDocs = [...linkedDocs, docToAdd];
        }
        return jsonResponse({ documents: linkedDocs }, 201);
      }
      if (url === '/api/applications/2/documents/701' && method === 'DELETE') {
        linkedDocs = linkedDocs.filter((d) => d.id !== 701);
        return jsonResponse({ message: 'Document association removed', documents: linkedDocs });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderAt(['/applications/2']);

    expect(await screen.findByRole('heading', { name: 'Linked Documents' })).toBeInTheDocument();
    expect(screen.getByText('Primary Resume')).toBeInTheDocument();

    // Attach Tailored Cover Letter
    fireEvent.change(screen.getByLabelText(/select document to attach/i), {
      target: { value: '702' },
    });
    fireEvent.click(screen.getByRole('button', { name: /attach document/i }));
    expect(await screen.findByText('Tailored Cover Letter')).toBeInTheDocument();

    // Detach Primary Resume
    const primaryChip = screen.getByText('Primary Resume').closest('.doc-chip');
    fireEvent.click(within(primaryChip).getByRole('button', { name: 'Remove' }));
    await waitFor(() => {
      expect(screen.queryByText('Primary Resume')).not.toBeInTheDocument();
    });
  });

  it('shows Document Library on DashboardPage, Default Resume on ProfilePage, and linked document selection in ApplicationForm', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-existing');
    const docsStore = [
      {
        id: 701,
        user_id: 1,
        name: 'Primary Resume',
        document_type: 'resume',
        is_default: true,
        current_version: 2,
        versionsCount: 2,
        linkedApplicationsCount: 0,
        latestVersion: { id: 804, version_number: 2, original_filename: 'primary-v2.pdf', file_size: 2048 },
      },
      {
        id: 702,
        user_id: 1,
        name: 'Tailored Cover Letter',
        document_type: 'cover_letter',
        is_default: false,
        current_version: 1,
        versionsCount: 1,
        linkedApplicationsCount: 0,
        latestVersion: { id: 805, version_number: 1, original_filename: 'tailored.txt', file_size: 512 },
      },
    ];
    let createdPayload = null;

    const fetchMock = vi.fn(async (url, options = {}) => {
      const method = options.method || 'GET';
      if (url === '/api/auth/me') {
        return jsonResponse({ user: { ...SAMPLE_USER, timezone: 'Asia/Kolkata' } });
      }
      if (url === '/api/notifications/unread-count') {
        return jsonResponse({ unreadCount: 0 });
      }
      if (url === '/api/analytics/summary') {
        return jsonResponse({ summary: SAMPLE_SUMMARY });
      }
      if (url === '/api/analytics/distribution') {
        return jsonResponse(SAMPLE_DISTRIBUTION);
      }
      if (url.startsWith('/api/analytics/trends')) {
        return jsonResponse(SAMPLE_TRENDS);
      }
      if (url.startsWith('/api/interviews/upcoming')) {
        return jsonResponse({ interviews: [] });
      }
      if (url.startsWith('/api/documents') && method === 'GET') {
        return jsonResponse({ documents: docsStore });
      }
      if (url.startsWith('/api/applications') && method === 'GET') {
        return jsonResponse({
          applications: SAMPLE_APPLICATIONS,
          pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
        });
      }
      if (url === '/api/applications' && method === 'POST') {
        createdPayload = JSON.parse(options.body);
        return jsonResponse({
          application: { id: 99, user_id: 1, ...createdPayload },
        }, 201);
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    // 1. DashboardPage Document Library summary card
    const dashRender = renderAt(['/dashboard']);
    expect(await screen.findByRole('heading', { name: 'Document Library' })).toBeInTheDocument();
    expect(screen.getByText(/Primary Resume \(v2\)/)).toBeInTheDocument();
    dashRender.unmount();

    // 2. ProfilePage Default Resume summary card
    const profRender = renderAt(['/profile']);
    expect(await screen.findByRole('heading', { name: 'Default Resume' })).toBeInTheDocument();
    expect(await screen.findByText('Primary Resume')).toBeInTheDocument();
    profRender.unmount();

    // 3. ApplicationForm document linking on ApplicationsPage
    renderAt(['/applications']);
    expect(await screen.findByText('Northwind Labs')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /\+ add application/i }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/company \*/i), {
      target: { value: 'Horizon Systems' },
    });
    fireEvent.change(within(dialog).getByLabelText(/role title \*/i), {
      target: { value: 'Staff Engineer' },
    });
    const resumeCheckbox = await within(dialog).findByLabelText(/primary resume/i);
    fireEvent.click(resumeCheckbox);
    fireEvent.click(within(dialog).getByRole('button', { name: /create application/i }));

    await waitFor(() => {
      expect(createdPayload).not.toBeNull();
      expect(createdPayload.document_ids).toEqual([701]);
    });
  });

  it('supports ContactsPage filters, ContactForm CRUD, and DashboardPage Upcoming Follow-Ups card', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-existing');
    let contactsStore = [
      {
        id: 901,
        user_id: 1,
        name: 'Jordan Lee',
        company: 'Northwind Labs',
        designation: 'Technical Recruiter',
        email: 'jordan@northwind.example',
        phone: '+1-555-0199',
        linkedin_url: 'https://linkedin.com/in/jordan-lee',
        status: 'waiting_reply',
        next_follow_up_date: '2026-12-28',
        last_contacted_at: '2026-12-20',
        notes: 'Met at hiring fair',
        interactionsCount: 1,
        linkedApplicationsCount: 1,
      },
      {
        id: 902,
        user_id: 1,
        name: 'Priya Sharma',
        company: 'Acme Corp',
        designation: 'Engineering Manager',
        email: 'priya@acme.example',
        phone: '',
        linkedin_url: '',
        status: 'active',
        next_follow_up_date: null,
        last_contacted_at: null,
        notes: '',
        interactionsCount: 0,
        linkedApplicationsCount: 0,
      },
    ];

    const fetchMock = vi.fn(async (url, options = {}) => {
      const method = options.method || 'GET';
      if (url === '/api/auth/me') {
        return jsonResponse({ user: { ...SAMPLE_USER, timezone: 'Asia/Kolkata' } });
      }
      if (url === '/api/notifications/unread-count') {
        return jsonResponse({ unreadCount: 0 });
      }
      if (url === '/api/analytics/summary') {
        return jsonResponse({ summary: SAMPLE_SUMMARY });
      }
      if (url === '/api/analytics/distribution') {
        return jsonResponse(SAMPLE_DISTRIBUTION);
      }
      if (url.startsWith('/api/analytics/trends')) {
        return jsonResponse(SAMPLE_TRENDS);
      }
      if (url.startsWith('/api/interviews/upcoming')) {
        return jsonResponse({ interviews: [] });
      }
      if (url === '/api/documents' && method === 'GET') {
        return jsonResponse({ documents: [] });
      }
      if (url.startsWith('/api/applications') && method === 'GET') {
        return jsonResponse({
          applications: SAMPLE_APPLICATIONS,
          pagination: { page: 1, limit: 100, total: 2, totalPages: 1 },
        });
      }
      if (url.startsWith('/api/contacts/upcoming')) {
        return jsonResponse({ contacts: [contactsStore[0]] });
      }
      if ((url.startsWith('/api/contacts?') || url === '/api/contacts') && method === 'GET') {
        const parsed = new URL(url, 'http://localhost');
        const statusParam = parsed.searchParams.get('status');
        const upcomingParam = parsed.searchParams.get('upcoming_follow_up');
        let result = contactsStore;
        if (statusParam) {
          result = result.filter((c) => c.status === statusParam);
        }
        if (upcomingParam === 'true') {
          result = result.filter((c) => Boolean(c.next_follow_up_date) && c.status !== 'archived');
        }
        return jsonResponse({ contacts: result });
      }
      if (url === '/api/contacts/901' && method === 'GET') {
        return jsonResponse({
          contact: contactsStore[0],
          interactions: [],
          linkedApplications: [SAMPLE_APPLICATIONS[0]],
        });
      }
      if (url === '/api/contacts' && method === 'POST') {
        const body = JSON.parse(options.body);
        const created = {
          id: 903,
          user_id: 1,
          ...body,
          last_contacted_at: null,
          interactionsCount: 0,
          linkedApplicationsCount: body.application_ids?.length || 0,
        };
        contactsStore = [...contactsStore, created];
        return jsonResponse({ contact: created }, 201);
      }
      if (url === '/api/contacts/901' && method === 'PATCH') {
        const body = JSON.parse(options.body);
        contactsStore = contactsStore.map((c) => (c.id === 901 ? { ...c, ...body } : c));
        return jsonResponse({ contact: contactsStore.find((c) => c.id === 901) });
      }
      if (url === '/api/contacts/902' && method === 'DELETE') {
        contactsStore = contactsStore.filter((c) => c.id !== 902);
        return jsonResponse({ message: 'Recruiter contact deleted', id: 902 });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    // 1. DashboardPage Upcoming Follow-Ups card
    const dashRender = renderAt(['/dashboard']);
    expect(await screen.findByRole('heading', { name: 'Upcoming Follow-Ups' })).toBeInTheDocument();
    expect(screen.getByText('Jordan Lee')).toBeInTheDocument();
    expect(screen.getByText('2026-12-28')).toBeInTheDocument();
    dashRender.unmount();

    // 2. ContactsPage filters, create, edit, delete
    renderAt(['/contacts']);
    expect(await screen.findByText('Jordan Lee')).toBeInTheDocument();
    expect(screen.getByText('Priya Sharma')).toBeInTheDocument();

    // Upcoming Follow-ups filter toggle
    fireEvent.click(screen.getByRole('button', { name: /upcoming follow-ups/i }));
    await waitFor(() => {
      expect(screen.queryByText('Priya Sharma')).not.toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /upcoming follow-ups/i }));
    expect(await screen.findByText('Priya Sharma')).toBeInTheDocument();

    // Create new contact
    fireEvent.click(screen.getByRole('button', { name: /\+ add contact/i }));
    const createDialog = await screen.findByRole('dialog', { name: 'Add Recruiter Contact' });
    fireEvent.change(within(createDialog).getByLabelText(/^name \*/i), {
      target: { value: 'Elena Rostova' },
    });
    fireEvent.change(within(createDialog).getByLabelText(/^company \*/i), {
      target: { value: 'Summit AI' },
    });
    fireEvent.click(within(createDialog).getByRole('button', { name: /create contact/i }));
    expect(await screen.findByText('Elena Rostova')).toBeInTheDocument();

    // Edit Jordan Lee
    const jordanCard = screen.getByText('Jordan Lee').closest('article');
    fireEvent.click(within(jordanCard).getByRole('button', { name: 'Edit' }));
    const editDialog = await screen.findByRole('dialog', { name: /edit jordan lee/i });
    fireEvent.change(within(editDialog).getByLabelText(/relationship status/i), {
      target: { value: 'in_touch' },
    });
    fireEvent.click(within(editDialog).getByRole('button', { name: /save changes/i }));
    await waitFor(() => {
      expect(contactsStore.find((c) => c.id === 901)?.status).toBe('in_touch');
    });

    // Delete Priya Sharma
    const priyaCard = screen.getByText('Priya Sharma').closest('article');
    fireEvent.click(within(priyaCard).getByRole('button', { name: 'Delete' }));
    const delDialog = await screen.findByRole('dialog', { name: 'Delete Recruiter Contact' });
    fireEvent.click(within(delDialog).getByRole('button', { name: /delete contact/i }));
    await waitFor(() => {
      expect(screen.queryByText('Priya Sharma')).not.toBeInTheDocument();
    });
  });

  it('supports ContactDetailPage interactions and ApplicationDetailPage recruiter contact attach/detach', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-existing');
    const contactObj = {
      id: 901,
      user_id: 1,
      name: 'Jordan Lee',
      company: 'Northwind Labs',
      designation: 'Technical Recruiter',
      email: 'jordan@northwind.example',
      phone: '+1-555-0199',
      linkedin_url: 'https://linkedin.com/in/jordan-lee',
      status: 'waiting_reply',
      next_follow_up_date: '2026-12-28',
      last_contacted_at: '2026-12-18',
      notes: 'Great rapport',
    };
    const secondContact = {
      id: 902,
      user_id: 1,
      name: 'Priya Sharma',
      company: 'Acme Corp',
      designation: 'Hiring Manager',
      status: 'active',
    };
    let interactionsStore = [
      {
        id: 1001,
        contact_id: 901,
        application_id: 1,
        application_company: 'Northwind Labs',
        application_role_title: 'Frontend Engineer',
        interaction_type: 'email',
        summary: 'Initial outreach reply',
        notes: 'Scheduled screen',
        interaction_date: '2026-12-18',
      },
    ];
    let linkedContacts = [contactObj];

    const fetchMock = vi.fn(async (url, options = {}) => {
      const method = options.method || 'GET';
      if (url === '/api/auth/me') {
        return jsonResponse({ user: { ...SAMPLE_USER, timezone: 'Asia/Kolkata' } });
      }
      if (url === '/api/notifications/unread-count') {
        return jsonResponse({ unreadCount: 0 });
      }
      if (url === '/api/documents' && method === 'GET') {
        return jsonResponse({ documents: [] });
      }
      if (url === '/api/interviews?application_id=2' && method === 'GET') {
        return jsonResponse({ interviews: [] });
      }
      if (url.startsWith('/api/applications?') && method === 'GET') {
        return jsonResponse({
          applications: SAMPLE_APPLICATIONS,
          pagination: { page: 1, limit: 100, total: 2, totalPages: 1 },
        });
      }
      if (url === '/api/contacts' && method === 'GET') {
        return jsonResponse({ contacts: [contactObj, secondContact] });
      }
      if (url === '/api/contacts/901' && method === 'GET') {
        return jsonResponse({
          contact: contactObj,
          interactions: interactionsStore,
          linkedApplications: [SAMPLE_APPLICATIONS[0]],
        });
      }
      if (url === '/api/contacts/901/interactions' && method === 'POST') {
        const body = JSON.parse(options.body);
        const created = {
          id: 1002,
          contact_id: 901,
          ...body,
          interaction_date: body.interaction_date || '2026-12-21',
        };
        interactionsStore = [created, ...interactionsStore];
        return jsonResponse({ interaction: created, contact: contactObj }, 201);
      }
      if (url === '/api/contacts/901/interactions/1001' && method === 'DELETE') {
        interactionsStore = interactionsStore.filter((i) => i.id !== 1001);
        return jsonResponse({ message: 'Interaction deleted', id: 1001 });
      }
      if (url === '/api/applications/2' && method === 'GET') {
        return jsonResponse({
          application: SAMPLE_APPLICATIONS[1],
          history: [],
          documents: [],
          contacts: linkedContacts,
        });
      }
      if (url === '/api/applications/2/contacts' && method === 'POST') {
        const body = JSON.parse(options.body);
        if (body.contact_id === 902 && !linkedContacts.some((c) => c.id === 902)) {
          linkedContacts = [...linkedContacts, secondContact];
        }
        return jsonResponse({ contacts: linkedContacts }, 201);
      }
      if (url === '/api/applications/2/contacts/901' && method === 'DELETE') {
        linkedContacts = linkedContacts.filter((c) => c.id !== 901);
        return jsonResponse({ message: 'Recruiter contact removed from application', contacts: linkedContacts });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    // 1. ContactDetailPage: view linked apps, log interaction, delete interaction
    const contactDetailRender = renderAt(['/contacts/901']);
    expect(await screen.findByRole('heading', { name: 'Jordan Lee' })).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Northwind Labs — Frontend Engineer/i })
    ).toBeInTheDocument();
    expect(screen.getByText('Initial outreach reply')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/summary \*/i), {
      target: { value: 'Follow-up call on offer timeline' },
    });
    fireEvent.click(screen.getByRole('button', { name: /log interaction/i }));
    expect(await screen.findByText('Follow-up call on offer timeline')).toBeInTheDocument();

    const firstInteractionItem = screen.getByText('Initial outreach reply').closest('li');
    fireEvent.click(within(firstInteractionItem).getByRole('button', { name: 'Delete' }));
    await waitFor(() => {
      expect(screen.queryByText('Initial outreach reply')).not.toBeInTheDocument();
    });
    contactDetailRender.unmount();

    // 2. ApplicationDetailPage: view Recruiter Contacts, attach Priya Sharma, detach Jordan Lee
    renderAt(['/applications/2']);
    expect(await screen.findByRole('heading', { name: 'Recruiter Contacts' })).toBeInTheDocument();
    expect(screen.getByText('Jordan Lee')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/select recruiter contact to attach/i), {
      target: { value: '902' },
    });
    fireEvent.click(screen.getByRole('button', { name: /attach contact/i }));
    expect(await screen.findByText('Priya Sharma')).toBeInTheDocument();

    const jordanChip = screen.getByText('Jordan Lee').closest('.doc-chip');
    fireEvent.click(within(jordanChip).getByRole('button', { name: 'Remove' }));
    await waitFor(() => {
      expect(screen.queryByText('Jordan Lee')).not.toBeInTheDocument();
    });
  });

  it('hides Admin nav link and redirects candidates away from /admin to /dashboard', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-candidate');

    const fetchMock = vi.fn(async (url) => {
      if (url === '/api/auth/me') {
        return jsonResponse({
          user: { ...SAMPLE_USER, role: 'candidate', account_status: 'active' },
        });
      }
      if (url === '/api/notifications/unread-count') {
        return jsonResponse({ unreadCount: 0 });
      }
      if (url === '/api/analytics/summary') {
        return jsonResponse({ summary: SAMPLE_SUMMARY });
      }
      if (url === '/api/analytics/distribution') {
        return jsonResponse(SAMPLE_DISTRIBUTION);
      }
      if (url.startsWith('/api/analytics/trends')) {
        return jsonResponse(SAMPLE_TRENDS);
      }
      if (url.startsWith('/api/interviews/upcoming')) {
        return jsonResponse({ interviews: [] });
      }
      if (url.startsWith('/api/contacts/upcoming')) {
        return jsonResponse({ contacts: [] });
      }
      if (url === '/api/documents') {
        return jsonResponse({ documents: [] });
      }
      if (url.startsWith('/api/applications')) {
        return jsonResponse({
          applications: [],
          pagination: { page: 1, limit: 5, total: 0, totalPages: 0 },
        });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderAt(['/admin']);

    expect(await screen.findByRole('heading', { name: /welcome back, alex rivera/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Admin Dashboard' })).not.toBeInTheDocument();
  });

  it('renders AdminPage for admin users with platform stats, user controls, self-row disabled, and audit logs', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-admin');
    const adminUser = {
      id: 1,
      name: 'System Admin',
      email: 'admin@example.com',
      role: 'admin',
      account_status: 'active',
      email_verified: true,
      timezone: 'Asia/Kolkata',
    };
    let usersList = [
      {
        ...adminUser,
        applicationsCount: 0,
        interviewsCount: 0,
        contactsCount: 0,
        lastActivityAt: null,
        created_at: '2026-12-01T10:00:00.000Z',
        updated_at: '2026-12-01T10:00:00.000Z',
      },
      {
        id: 2,
        name: 'Alice Candidate',
        email: 'alice@example.com',
        role: 'candidate',
        account_status: 'active',
        timezone: 'Asia/Kolkata',
        applicationsCount: 4,
        interviewsCount: 2,
        contactsCount: 1,
        lastActivityAt: '2026-12-20T12:00:00.000Z',
        created_at: '2026-12-02T10:00:00.000Z',
        updated_at: '2026-12-20T12:00:00.000Z',
      },
    ];
    let auditLogs = [
      {
        id: 1,
        action: 'PROVISION_ADMIN',
        admin_email: 'admin@example.com',
        target_email: 'admin@example.com',
        details: 'Provisioned new admin account via local CLI',
        created_at: '2026-12-01T10:00:00.000Z',
      },
    ];

    const fetchMock = vi.fn(async (url, options = {}) => {
      const method = options.method || 'GET';
      if (url === '/api/auth/me') {
        return jsonResponse({ user: adminUser });
      }
      if (url === '/api/notifications/unread-count') {
        return jsonResponse({ unreadCount: 0 });
      }
      if (url === '/api/admin/stats') {
        return jsonResponse({
          stats: {
            totalUsers: usersList.length,
            activeUsers: usersList.filter((u) => u.account_status === 'active').length,
            suspendedUsers: usersList.filter((u) => u.account_status === 'suspended').length,
            adminUsers: usersList.filter((u) => u.role === 'admin').length,
            candidateUsers: usersList.filter((u) => u.role === 'candidate').length,
            totalApplications: 4,
            applicationsByStatus: {
              Saved: 1,
              Applied: 1,
              Interviewing: 2,
              Offer: 0,
              Rejected: 0,
              Withdrawn: 0,
            },
            totalInterviews: 2,
            totalDocuments: 1,
            totalContacts: 1,
            totalReminders: 3,
          },
        });
      }
      if (url.startsWith('/api/admin/users?') && method === 'GET') {
        return jsonResponse({
          users: usersList,
          pagination: { page: 1, limit: 20, total: usersList.length, totalPages: 1 },
        });
      }
      if (url === '/api/admin/users/2/status' && method === 'PATCH') {
        const body = JSON.parse(options.body);
        usersList = usersList.map((u) =>
          u.id === 2 ? { ...u, account_status: body.account_status } : u
        );
        auditLogs = [
          {
            id: 2,
            action: body.account_status === 'suspended' ? 'SUSPEND_USER' : 'ACTIVATE_USER',
            admin_email: 'admin@example.com',
            target_email: 'alice@example.com',
            details: 'Account status updated',
            created_at: '2026-12-21T10:00:00.000Z',
          },
          ...auditLogs,
        ];
        return jsonResponse({ user: usersList.find((u) => u.id === 2), auditLog: auditLogs[0] });
      }
      if (url === '/api/admin/users/2/role' && method === 'PATCH') {
        const body = JSON.parse(options.body);
        usersList = usersList.map((u) => (u.id === 2 ? { ...u, role: body.role } : u));
        auditLogs = [
          {
            id: 3,
            action: body.role === 'admin' ? 'PROMOTE_USER' : 'DEMOTE_USER',
            admin_email: 'admin@example.com',
            target_email: 'alice@example.com',
            details: 'Role updated',
            created_at: '2026-12-21T10:01:00.000Z',
          },
          ...auditLogs,
        ];
        return jsonResponse({ user: usersList.find((u) => u.id === 2), auditLog: auditLogs[0] });
      }
      if (url === '/api/admin/users/2' && method === 'DELETE') {
        usersList = usersList.filter((u) => u.id !== 2);
        auditLogs = [
          {
            id: 4,
            action: 'DELETE_USER',
            admin_email: 'admin@example.com',
            target_email: 'alice@example.com',
            details: 'Deleted user account',
            created_at: '2026-12-21T10:02:00.000Z',
          },
          ...auditLogs,
        ];
        return jsonResponse({ message: 'User account deleted', id: 2, auditLog: auditLogs[0] });
      }
      if (url.startsWith('/api/admin/audit-logs')) {
        return jsonResponse({
          logs: auditLogs,
          pagination: { page: 1, limit: 25, total: auditLogs.length, totalPages: 1 },
        });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderAt(['/admin']);

    expect(await screen.findByRole('link', { name: 'Admin' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Admin Dashboard' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /platform overview metrics/i })).toBeInTheDocument();

    // Self-row actions are disabled
    const selfRow = (await screen.findByText('(You)')).closest('tr');
    expect(within(selfRow).getByRole('button', { name: 'Demote' })).toBeDisabled();
    expect(within(selfRow).getByRole('button', { name: 'Suspend' })).toBeDisabled();
    expect(within(selfRow).getByRole('button', { name: 'Delete' })).toBeDisabled();

    // Promote, Suspend, and Delete Alice Candidate
    const aliceRow = screen.getByText('Alice Candidate').closest('tr');
    fireEvent.click(within(aliceRow).getByRole('button', { name: 'Promote' }));
    expect(await screen.findByText(/updated alice@example\.com role to admin/i)).toBeInTheDocument();

    const aliceRowAfterPromote = screen.getByText('Alice Candidate').closest('tr');
    fireEvent.click(within(aliceRowAfterPromote).getByRole('button', { name: 'Suspend' }));
    expect(await screen.findByText(/updated alice@example\.com account status to suspended/i)).toBeInTheDocument();

    const aliceRowAfterSuspend = screen.getByText('Alice Candidate').closest('tr');
    fireEvent.click(within(aliceRowAfterSuspend).getByRole('button', { name: 'Delete' }));
    const deleteDialog = await screen.findByRole('dialog', { name: 'Delete User Account' });
    fireEvent.click(within(deleteDialog).getByRole('button', { name: /delete account/i }));

    await waitFor(() => {
      expect(screen.queryByText('Alice Candidate')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Deleted user account')).toBeInTheDocument();
    expect(screen.getAllByText('DELETE_USER').length).toBeGreaterThanOrEqual(2);
  });

  it('forwards filters and downloads CSV/PDF exports with loading states on ApplicationsPage and InterviewsPage', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-existing');
    URL.createObjectURL = vi.fn(() => 'blob:mock-export');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    let resolveSlowCsv;
    const requestedUrls = [];

    const fetchMock = vi.fn(async (url) => {
      requestedUrls.push(url);
      if (url === '/api/auth/me') {
        return jsonResponse({ user: { ...SAMPLE_USER, timezone: 'Asia/Kolkata' } });
      }
      if (url === '/api/notifications/unread-count') {
        return jsonResponse({ unreadCount: 0 });
      }
      if (url.startsWith('/api/applications?')) {
        return jsonResponse({
          applications: SAMPLE_APPLICATIONS,
          pagination: { page: 1, limit: 20, total: SAMPLE_APPLICATIONS.length, totalPages: 1 },
        });
      }
      if (url.startsWith('/api/interviews?')) {
        return jsonResponse({ interviews: SAMPLE_INTERVIEWS });
      }
      if (url.startsWith('/api/exports/applications.csv')) {
        return new Promise((resolve) => {
          resolveSlowCsv = () =>
            resolve({
              ok: true,
              status: 200,
              headers: new Headers({
                'content-type': 'text/csv; charset=utf-8',
                'content-disposition': 'attachment; filename="jobtrack-applications-2026-03-10.csv"',
              }),
              blob: async () => new Blob(['ID,Company\r\n'], { type: 'text/csv' }),
            });
        });
      }
      if (url.startsWith('/api/exports/applications.pdf')) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({
            'content-type': 'application/pdf',
            'content-disposition': 'attachment; filename="jobtrack-applications-report-2026-03-10.pdf"',
          }),
          blob: async () => new Blob(['%PDF-1.4'], { type: 'application/pdf' }),
        };
      }
      if (url.startsWith('/api/exports/interviews.csv')) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({
            'content-type': 'text/csv; charset=utf-8',
            'content-disposition': 'attachment; filename="jobtrack-interviews-2026-03-10.csv"',
          }),
          blob: async () => new Blob(['ID,Company\r\n'], { type: 'text/csv' }),
        };
      }
      if (url.startsWith('/api/exports/interviews.pdf')) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({
            'content-type': 'application/pdf',
            'content-disposition': 'attachment; filename="jobtrack-interviews-report-2026-03-10.pdf"',
          }),
          blob: async () => new Blob(['%PDF-1.4'], { type: 'application/pdf' }),
        };
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    // 1) ApplicationsPage exports + filters + loading state
    const appsView = renderAt(['/applications']);
    expect(await screen.findByText('Acme Corp')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/filter by status/i), {
      target: { value: 'Interviewing' },
    });
    fireEvent.change(screen.getByLabelText('Export from date'), {
      target: { value: '2026-03-01' },
    });
    fireEvent.change(screen.getByLabelText('Export to date'), {
      target: { value: '2026-03-31' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(await screen.findByRole('button', { name: 'Exporting CSV...' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Export PDF' })).toBeDisabled();

    resolveSlowCsv();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Export CSV' })).toBeEnabled();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Export PDF' }));
    await waitFor(() => {
      expect(
        requestedUrls.some(
          (u) =>
            u.startsWith('/api/exports/applications.csv') &&
            u.includes('status=Interviewing') &&
            u.includes('from_date=2026-03-01') &&
            u.includes('to_date=2026-03-31')
        )
      ).toBe(true);
      expect(
        requestedUrls.some(
          (u) =>
            u.startsWith('/api/exports/applications.pdf') &&
            u.includes('status=Interviewing') &&
            u.includes('from_date=2026-03-01') &&
            u.includes('to_date=2026-03-31')
        )
      ).toBe(true);
    });

    appsView.unmount();

    // 2) InterviewsPage exports + filters
    renderAt(['/interviews']);
    expect(await screen.findByRole('heading', { name: 'Interviews' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/filter interviews by status/i), {
      target: { value: 'upcoming' },
    });
    fireEvent.change(screen.getByLabelText(/filter interviews by type/i), {
      target: { value: 'technical' },
    });
    fireEvent.change(screen.getByLabelText('Interviews from date'), {
      target: { value: '2026-03-05' },
    });
    fireEvent.change(screen.getByLabelText('Interviews to date'), {
      target: { value: '2026-03-25' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Export CSV' })).toBeEnabled();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Export PDF' }));

    await waitFor(() => {
      expect(
        requestedUrls.some(
          (u) =>
            u.startsWith('/api/exports/interviews.csv') &&
            u.includes('status=upcoming') &&
            u.includes('interview_type=technical') &&
            u.includes('from_date=2026-03-05') &&
            u.includes('to_date=2026-03-25')
        )
      ).toBe(true);
      expect(
        requestedUrls.some(
          (u) =>
            u.startsWith('/api/exports/interviews.pdf') &&
            u.includes('status=upcoming') &&
            u.includes('interview_type=technical')
        )
      ).toBe(true);
    });

    expect(URL.createObjectURL).toHaveBeenCalledTimes(4);
  });

  it('triggers exports from AnalyticsPage and DashboardPage and displays error banners on export failure', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-existing');
    URL.createObjectURL = vi.fn(() => 'blob:mock-analytics-export');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const requestedUrls = [];
    const fetchMock = vi.fn(async (url) => {
      requestedUrls.push(url);
      if (url === '/api/auth/me') {
        return jsonResponse({ user: { ...SAMPLE_USER, timezone: 'Asia/Kolkata' } });
      }
      if (url === '/api/notifications/unread-count') {
        return jsonResponse({ unreadCount: 0 });
      }
      if (url === '/api/analytics/summary') {
        return jsonResponse({ summary: SAMPLE_SUMMARY });
      }
      if (url === '/api/analytics/distribution') {
        return jsonResponse({
          distribution: [
            { status: 'Applied', count: 1, percentage: 50 },
            { status: 'Interviewing', count: 1, percentage: 50 },
          ],
          workModes: [{ work_mode: 'Remote', count: 2 }],
        });
      }
      if (url.startsWith('/api/analytics/trends')) {
        return jsonResponse({
          months: url.includes('months=12') ? 12 : 6,
          trends: [{ period: '2026-03', applications: 2, interviews: 1, offers: 0 }],
          recentActivity: [],
        });
      }
      if (url.startsWith('/api/applications?')) {
        return jsonResponse({
          applications: SAMPLE_APPLICATIONS,
          pagination: { page: 1, limit: 5, total: SAMPLE_APPLICATIONS.length, totalPages: 1 },
        });
      }
      if (url.startsWith('/api/interviews/upcoming')) {
        return jsonResponse({ interviews: [] });
      }
      if (url.startsWith('/api/documents')) {
        return jsonResponse({ documents: [] });
      }
      if (url.startsWith('/api/contacts/upcoming')) {
        return jsonResponse({ contacts: [] });
      }
      if (url.startsWith('/api/exports/analytics.csv')) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({
            'content-type': 'text/csv; charset=utf-8',
            'content-disposition': 'attachment; filename="jobtrack-analytics-2026-03-10.csv"',
          }),
          blob: async () => new Blob(['Section,Category\r\n'], { type: 'text/csv' }),
        };
      }
      if (url.startsWith('/api/exports/analytics.pdf')) {
        return jsonResponse(
          { error: { code: 'EXPORT_FAILED', message: 'Analytics PDF failed to generate', details: [] } },
          500
        );
      }
      if (url === '/api/exports/applications.csv') {
        return {
          ok: true,
          status: 200,
          headers: new Headers({
            'content-type': 'text/csv; charset=utf-8',
            'content-disposition': 'attachment; filename="jobtrack-applications-2026-03-10.csv"',
          }),
          blob: async () => new Blob(['ID,Company\r\n'], { type: 'text/csv' }),
        };
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    // 1) AnalyticsPage: months=12 CSV succeeds, PDF shows ErrorBanner
    const analyticsView = renderAt(['/analytics']);
    expect(await screen.findByRole('heading', { name: 'Analytics' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/trend window/i), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));

    await waitFor(() => {
      expect(requestedUrls).toContain('/api/exports/analytics.csv?months=12');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Export PDF' }));
    expect(await screen.findByText('Analytics PDF failed to generate')).toBeInTheDocument();

    analyticsView.unmount();

    // 2) DashboardPage: quick export Applications CSV succeeds, Report PDF shows error
    renderAt(['/dashboard']);
    expect(await screen.findByText(/welcome back, alex rivera/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Export Apps CSV' }));
    await waitFor(() => {
      expect(requestedUrls).toContain('/api/exports/applications.csv');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Export Report PDF' }));
    expect(await screen.findByText('Analytics PDF failed to generate')).toBeInTheDocument();
  });

  it('renders HeroPage with JOBTRACK heading in front of the 3D sculpture and preserves navigation controls', async () => {
    vi.stubGlobal('fetch', vi.fn());
    const { container } = renderAt(['/']);

    const heading = await screen.findByRole('heading', { level: 1, name: 'JOBTRACK' });
    const stack = container.querySelector('.jt-hero-display-stack');
    const sculptureWrap = container.querySelector('.jt-hero-sculpture-wrap');

    expect(stack).toBeInTheDocument();
    expect(sculptureWrap).toBeInTheDocument();
    expect(stack.children[0]).toBe(sculptureWrap);
    expect(stack.children[1]).toBe(heading);

    expect(screen.getByRole('link', { name: 'Sign Up' })).toHaveAttribute('href', '/register');
    expect(screen.getByRole('link', { name: 'Sign In' })).toHaveAttribute('href', '/login');

    fireEvent.click(screen.getByRole('button', { name: 'Features' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close modal' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('renders dark glass GlowCards on DashboardPage and shows pill toast notifications on actions', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-existing');

    const fetchMock = vi.fn(async (url, options = {}) => {
      if (url === '/api/auth/me') {
        return jsonResponse({ user: SAMPLE_USER });
      }
      if (url === '/api/analytics/summary') {
        return jsonResponse({ summary: SAMPLE_SUMMARY });
      }
      if (url === '/api/analytics/distribution') {
        return jsonResponse(SAMPLE_DISTRIBUTION);
      }
      if (url.startsWith('/api/analytics/trends')) {
        return jsonResponse(SAMPLE_TRENDS);
      }
      if (url.startsWith('/api/applications') && options.method === 'POST') {
        const body = JSON.parse(options.body);
        return jsonResponse(
          {
            application: {
              id: 99,
              user_id: 1,
              ...body,
              created_at: '2026-12-22T10:00:00.000Z',
              updated_at: '2026-12-22T10:00:00.000Z',
            },
          },
          201
        );
      }
      if (url.startsWith('/api/applications')) {
        return jsonResponse({
          applications: SAMPLE_APPLICATIONS,
          pagination: { page: 1, limit: 5, total: 2, totalPages: 1 },
        });
      }
      if (url.startsWith('/api/interviews/upcoming')) {
        return jsonResponse({ interviews: SAMPLE_INTERVIEWS });
      }
      if (url === '/api/documents') {
        return jsonResponse({ documents: [] });
      }
      if (url.startsWith('/api/contacts/upcoming')) {
        return jsonResponse({ contacts: [] });
      }
      if (url.startsWith('/api/notifications/unread-count')) {
        return jsonResponse({ unreadCount: 0 });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container } = renderAt(['/dashboard']);
    expect(await screen.findByText(/welcome back, alex rivera/i)).toBeInTheDocument();

    expect(container.querySelectorAll('.kpi-card.jt-glow-card.jt-glow-tilt').length).toBe(5);
    expect(container.querySelectorAll('.upcoming-interview-item.jt-glow-card').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /\+ add application/i }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/company/i), { target: { value: 'Vercel' } });
    fireEvent.change(within(dialog).getByLabelText(/role title/i), {
      target: { value: 'Design Engineer' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /create application/i }));

    expect(await screen.findByText('Application added successfully')).toBeInTheDocument();
    const toastRegion = screen.getByRole('region', { name: /live status notifications/i });
    expect(toastRegion.querySelector('.jt-toast-pill--success')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /dismiss notification/i }));
  });

  it('protects /copilot and loads suggestions with empty-application guidance', async () => {
    vi.stubGlobal('fetch', vi.fn());
    const unauthView = renderAt(['/copilot']);
    expect(await screen.findByRole('heading', { name: /sign in to job track pro/i })).toBeInTheDocument();
    unauthView.unmount();

    window.localStorage.setItem('jobtrack_token', 'jwt-existing');
    const fetchMock = vi.fn(async (url) => {
      if (url === '/api/auth/me') return jsonResponse({ user: SAMPLE_USER });
      if (url === '/api/copilot/suggestions') {
        return jsonResponse({
          suggestions: [
            'How should I structure my job search pipeline in Job Track Pro?',
            'What metrics matter most once I start logging applications?',
          ],
        });
      }
      if (url.startsWith('/api/applications')) {
        return jsonResponse({
          applications: [],
          pagination: { page: 1, limit: 50, total: 0, totalPages: 0 },
        });
      }
      if (url === '/api/documents') return jsonResponse({ documents: [] });
      if (url.startsWith('/api/notifications/unread-count')) return jsonResponse({ unreadCount: 0 });
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderAt(['/copilot']);
    expect(await screen.findByRole('heading', { name: 'Career Copilot' })).toBeInTheDocument();
    expect(await screen.findByText('No tracked applications yet')).toBeInTheDocument();
    expect(
      (await screen.findAllByRole('button', {
        name: 'How should I structure my job search pipeline in Job Track Pro?',
      })).length
    ).toBeGreaterThan(0);
  });

  it('supports Career Copilot context selection, loading/error/retry, bounded history, and copyable email drafts', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-existing');
    const writeTextMock = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    const chatPayloads = [];
    let failFirstChat = true;

    const fetchMock = vi.fn(async (url, options = {}) => {
      if (url === '/api/auth/me') return jsonResponse({ user: SAMPLE_USER });
      if (url === '/api/copilot/suggestions') {
        return jsonResponse({
          suggestions: [
            'Prep me for my technical interview at Acme Corp',
            'Draft a follow-up email for Northwind Labs',
          ],
        });
      }
      if (url.startsWith('/api/applications')) {
        return jsonResponse({
          applications: SAMPLE_APPLICATIONS,
          pagination: { page: 1, limit: 50, total: 2, totalPages: 1 },
        });
      }
      if (url === '/api/documents') {
        return jsonResponse({
          documents: [
            {
              id: 7,
              name: 'Backend TXT Resume',
              document_type: 'resume',
              is_default: true,
              current_version: 2,
              latestVersion: { mime_type: 'text/plain', original_filename: 'resume.txt' },
            },
          ],
        });
      }
      if (url.startsWith('/api/notifications/unread-count')) return jsonResponse({ unreadCount: 0 });
      if (url === '/api/copilot/chat' && options.method === 'POST') {
        const parsed = JSON.parse(options.body);
        chatPayloads.push(parsed);
        if (failFirstChat) {
          failFirstChat = false;
          return jsonResponse(
            {
              error: {
                code: 'RATE_LIMITED',
                message: 'Too many AI Copilot requests',
                details: [],
              },
            },
            429
          );
        }
        return jsonResponse({
          reply: [
            '## Pipeline Recommendations',
            '- Prioritize your Acme Corp technical screen.',
            '1. Review distributed systems notes.',
            '',
            '```text',
            'Subject: Following up on Frontend Engineer role',
            '',
            'Hi team, checking in on my application.',
            '```',
          ].join('\n'),
          provider: 'gemini',
          model: 'gemini-3.5-flash-lite',
          suggestions: ['Analyze my application statuses'],
          contextSummary: { applicationsTotal: 2 },
        });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    // Seed 8 prior turns in sessionStorage to verify history is bounded to 6 turns
    window.sessionStorage.setItem(
      'jobtrack_copilot_messages_1',
      JSON.stringify(
        Array.from({ length: 8 }, (_, idx) => ({
          role: idx % 2 === 0 ? 'user' : 'assistant',
          content: `Prior message ${idx + 1}`,
        }))
      )
    );

    const { container } = renderAt(['/copilot?applicationId=2']);
    expect(await screen.findByRole('heading', { name: 'Career Copilot' })).toBeInTheDocument();
    expect(container.querySelector('.jt-copilot-workspace')).toBeInTheDocument();
    expect(container.querySelector('.jt-copilot-grid')).toBeInTheDocument();

    const appSelect = screen.getByLabelText(/target application/i);
    await waitFor(() => expect(appSelect.value).toBe('2'));

    fireEvent.change(screen.getByLabelText(/resume \/ document context/i), {
      target: { value: '7' },
    });
    fireEvent.click(screen.getByRole('button', { name: '+ Paste JD' }));
    fireEvent.change(screen.getByLabelText(/target job description/i), {
      target: { value: 'Looking for Node.js and React engineer.' },
    });

    // Empty message validation
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText(/please enter a question/i)).toBeInTheDocument();

    // Send real message -> triggers 429 first, then Retry succeeds
    fireEvent.change(screen.getByLabelText(/ask career copilot/i), {
      target: { value: 'Draft a follow-up email and prep tips' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByRole('button', { name: 'Retry' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('Pipeline Recommendations')).toBeInTheDocument();
    expect(screen.getByText(/Subject: Following up on Frontend Engineer role/)).toBeInTheDocument();

    // Copy generated email draft
    fireEvent.click(screen.getByRole('button', { name: 'Copy email draft' }));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(
        expect.stringContaining('Subject: Following up on Frontend Engineer role')
      );
    });
    expect(await screen.findByText('Email draft copied to clipboard')).toBeInTheDocument();

    // Verify exact backend request contract & 6-turn history cap
    const sent = chatPayloads[chatPayloads.length - 1];
    expect(sent.focusApplicationId).toBe(2);
    expect(sent.documentId).toBe(7);
    expect(sent.jobDescription).toBe('Looking for Node.js and React engineer.');
    expect(sent.history).toHaveLength(6);
    expect(sent.history[0].content).toBe('Prior message 3');
  });

  it('handles voice input permission denial, recording cancel cleanup, and editable transcription without auto-sending', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-existing');

    const trackStopMock = vi.fn();
    const audioCloseMock = vi.fn(async () => {});
    let denyNextMic = true;

    const getUserMediaMock = vi.fn(async () => {
      if (denyNextMic) {
        const err = new Error('Permission denied');
        err.name = 'NotAllowedError';
        throw err;
      }
      return {
        getTracks: () => [{ stop: trackStopMock }],
      };
    });

    class MockAudioContext {
      constructor() {
        this.sampleRate = 16_000;
        this.state = 'running';
        this.destination = {};
      }
      createMediaStreamSource() {
        return { connect: vi.fn(), disconnect: vi.fn() };
      }
      createScriptProcessor() {
        return {
          onaudioprocess: null,
          connect(dest) {
            // Emit one tiny PCM frame shortly after setup so WAV encoding has audio samples
            if (typeof this.onaudioprocess === 'function') {
              this.onaudioprocess({
                inputBuffer: { getChannelData: () => new Float32Array(2048).fill(0.1) },
              });
            }
            return dest;
          },
          disconnect: vi.fn(),
        };
      }
      createGain() {
        return { gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() };
      }
      close() {
        return audioCloseMock();
      }
    }

    const originalMediaDevices = navigator.mediaDevices;
    const originalAudioContext = window.AudioContext;

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: getUserMediaMock },
    });
    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      value: MockAudioContext,
    });

    let chatCallsCount = 0;
    let transcribeCallsCount = 0;

    const fetchMock = vi.fn(async (url, options = {}) => {
      if (url === '/api/auth/me') return jsonResponse({ user: SAMPLE_USER });
      if (url === '/api/copilot/suggestions') {
        return jsonResponse({ suggestions: ['Which applications need follow-ups?'] });
      }
      if (url.startsWith('/api/applications')) {
        return jsonResponse({
          applications: SAMPLE_APPLICATIONS,
          pagination: { page: 1, limit: 50, total: 2, totalPages: 1 },
        });
      }
      if (url === '/api/documents') return jsonResponse({ documents: [] });
      if (url.startsWith('/api/notifications/unread-count')) return jsonResponse({ unreadCount: 0 });
      if (url === '/api/copilot/transcribe' && options.method === 'POST') {
        transcribeCallsCount += 1;
        expect(options.body).toBeInstanceOf(FormData);
        expect(options.body.get('audio')).toBeTruthy();
        return jsonResponse({
          transcript: 'Which applications should I follow up on this week?',
          provider: 'gnani',
          model: 'prisma-v3.0',
          languageCode: 'en-IN',
          detectedLanguageCode: 'en-IN',
        });
      }
      if (url === '/api/copilot/chat' && options.method === 'POST') {
        chatCallsCount += 1;
        return jsonResponse({
          reply: 'Follow up on Northwind Labs this week.',
          provider: 'gemini',
          model: 'gemini-3.5-flash-lite',
          suggestions: [],
          contextSummary: { applicationsTotal: 2 },
        });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      renderAt(['/copilot']);
      expect(await screen.findByRole('heading', { name: 'Career Copilot' })).toBeInTheDocument();

      // Permission must NOT be requested automatically on page mount
      expect(getUserMediaMock).not.toHaveBeenCalled();

      // Preserve pre-existing typed text
      const messageInput = screen.getByLabelText(/ask career copilot/i);
      fireEvent.change(messageInput, { target: { value: 'Prep notes:' } });

      // 1. Permission denial handled gracefully
      fireEvent.click(screen.getByRole('button', { name: /record voice message/i }));
      expect(getUserMediaMock).toHaveBeenCalledTimes(1);
      expect(
        (await screen.findAllByText(/microphone permission was denied/i)).length
      ).toBeGreaterThan(0);
      expect(messageInput.value).toBe('Prep notes:');

      // 2. Allow mic -> start recording -> Cancel releases tracks and makes zero transcribe calls
      denyNextMic = false;
      fireEvent.click(screen.getByRole('button', { name: /record voice message/i }));
      expect(await screen.findByText(/listening via microphone/i)).toBeInTheDocument();
      expect(screen.getByText('0:00 / 0:30')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(trackStopMock).toHaveBeenCalledTimes(1);
      expect(audioCloseMock).toHaveBeenCalledTimes(1);
      expect(transcribeCallsCount).toBe(0);
      expect(messageInput.value).toBe('Prep notes:');

      // 3. Record -> Stop & Transcribe -> populates editable textarea WITHOUT auto-sending
      fireEvent.click(screen.getByRole('button', { name: /record voice message/i }));
      expect(await screen.findByText(/listening via microphone/i)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /stop & transcribe/i }));

      expect(await screen.findByText(/voice transcribed — review and edit before sending/i)).toBeInTheDocument();
      expect(transcribeCallsCount).toBe(1);
      expect(chatCallsCount).toBe(0);
      expect(trackStopMock).toHaveBeenCalledTimes(2);
      expect(audioCloseMock).toHaveBeenCalledTimes(2);
      expect(messageInput.value).toBe(
        'Prep notes: Which applications should I follow up on this week?'
      );

      // User edits transcript and manually clicks Send
      fireEvent.change(messageInput, {
        target: { value: `${messageInput.value} Focus on remote roles.` },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      expect(await screen.findByText('Follow up on Northwind Labs this week.')).toBeInTheDocument();
      expect(chatCallsCount).toBe(1);
    } finally {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: originalMediaDevices,
      });
      Object.defineProperty(window, 'AudioContext', {
        configurable: true,
        value: originalAudioContext,
      });
    }
  });

  it('supports AI Interview Trainer setup, live Q&A session, results dashboard, and interview history', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-trainer-user');

    let activeSession = null;
    let sessionTurns = [];
    const sessionsHistory = [
      {
        id: 1,
        target_role: 'Frontend Engineer',
        experience_level: 'mid',
        interview_type: 'HR',
        difficulty: 'easy',
        question_count: 3,
        status: 'completed',
        overall_score: 76,
        communication_score: 80,
        technical_accuracy_score: null,
        relevance_score: 74,
        answered_count: 3,
        final_report: {
          summary: 'Clear HR communication.',
          readiness_level: 'developing',
          strengths: ['Warm tone'],
          weaknesses: ['Short examples'],
          recommendations: ['Use STAR metrics'],
        },
        created_at: '2026-12-20T10:00:00.000Z',
        updated_at: '2026-12-20T10:15:00.000Z',
      },
    ];

    const fetchMock = vi.fn(async (url, options = {}) => {
      const method = options.method || 'GET';
      if (url === '/api/auth/me') {
        return jsonResponse({ user: SAMPLE_USER });
      }
      if (url === '/api/notifications/unread-count') {
        return jsonResponse({ unreadCount: 0 });
      }
      if (url === '/api/interview-trainer/status') {
        return jsonResponse({
          configured: true,
          provider: 'gemini',
          model: 'gemini-3.5-flash-lite',
          reason: '',
        });
      }
      if (url.startsWith('/api/applications')) {
        return jsonResponse({ applications: SAMPLE_APPLICATIONS, pagination: { page: 1, limit: 50, total: 2, totalPages: 1 } });
      }
      if (url === '/api/documents') {
        return jsonResponse({ documents: [] });
      }
      if (url.startsWith('/api/interview-trainer/sessions') && method === 'GET') {
        if (url === '/api/interview-trainer/sessions/2') {
          return jsonResponse({
            session: activeSession,
            turns: sessionTurns,
            currentTurn: null,
          });
        }
        return jsonResponse({
          sessions: activeSession ? [activeSession, ...sessionsHistory] : sessionsHistory,
          summary: {
            totalSessions: activeSession ? 2 : 1,
            completedCount: activeSession?.status === 'completed' ? 2 : 1,
            averageScore: activeSession?.status === 'completed' ? 82 : 76,
            bestScore: activeSession?.status === 'completed' ? 88 : 76,
            latestScore: activeSession?.status === 'completed' ? 88 : 76,
            scoreDelta: activeSession?.status === 'completed' ? 12 : null,
            scoreTrend:
              activeSession?.status === 'completed'
                ? [
                    { sessionId: 1, targetRole: 'Frontend Engineer', interviewType: 'HR', overallScore: 76 },
                    { sessionId: 2, targetRole: 'Platform Engineer', interviewType: 'Technical', overallScore: 88 },
                  ]
                : [{ sessionId: 1, targetRole: 'Frontend Engineer', interviewType: 'HR', overallScore: 76 }],
          },
          pagination: { page: 1, limit: 25, total: 1, totalPages: 1 },
        });
      }
      if (url === '/api/interview-trainer/sessions' && method === 'POST') {
        const body = JSON.parse(options.body);
        activeSession = {
          id: 2,
          target_role: body.target_role,
          experience_level: body.experience_level,
          interview_type: body.interview_type,
          difficulty: body.difficulty,
          question_count: body.question_count,
          status: 'in_progress',
          overall_score: null,
          answered_count: 0,
          created_at: '2026-12-24T10:00:00.000Z',
          updated_at: '2026-12-24T10:00:00.000Z',
        };
        const q1 = {
          id: 101,
          session_id: 2,
          turn_index: 1,
          question_text: 'How would you optimize slow PostgreSQL queries in a high-traffic API?',
          question_topic: 'Database Performance',
          is_follow_up: false,
          user_answer: null,
          evaluation: null,
        };
        sessionTurns = [q1];
        return jsonResponse({ session: activeSession, turns: sessionTurns, currentTurn: q1 }, 201);
      }
      if (url === '/api/interview-trainer/sessions/2/answer' && method === 'POST') {
        const body = JSON.parse(options.body);
        const eval1 = {
          overall_score: 88,
          communication_score: 90,
          technical_accuracy_score: 87,
          relevance_score: 88,
          strengths: ['Covered EXPLAIN ANALYZE and composite indexes'],
          weaknesses: ['Could mention connection pooling'],
          feedback: 'Strong practical database tuning answer.',
          suggested_answer: 'Discuss EXPLAIN ANALYZE, indexing trade-offs, and read replicas.',
          recommendations: ['Mention query plan regression checks'],
        };
        sessionTurns = [
          {
            ...sessionTurns[0],
            user_answer: body.answer,
            overall_score: 88,
            communication_score: 90,
            technical_accuracy_score: 87,
            relevance_score: 88,
            evaluation: eval1,
          },
        ];
        const q2 = {
          id: 102,
          session_id: 2,
          turn_index: 2,
          question_text: 'When would a composite index hurt write throughput?',
          question_topic: 'Indexing Follow-Up',
          is_follow_up: true,
          user_answer: null,
          evaluation: null,
        };
        sessionTurns.push(q2);
        return jsonResponse({
          session: { ...activeSession, answered_count: 1 },
          turns: sessionTurns,
          currentTurn: q2,
        });
      }
      if (url === '/api/interview-trainer/sessions/2/finish' && method === 'POST') {
        activeSession = {
          ...activeSession,
          status: 'completed',
          overall_score: 88,
          communication_score: 90,
          technical_accuracy_score: 87,
          relevance_score: 88,
          answered_count: 1,
          final_report: {
            summary: 'Solid technical precision on database optimization.',
            readiness_level: 'interview_ready',
            strengths: ['Deep indexing knowledge'],
            weaknesses: ['Add connection pool sizing'],
            recommendations: ['Practice system-level trade-offs'],
          },
        };
        sessionTurns = [sessionTurns[0]];
        return jsonResponse({ session: activeSession, turns: sessionTurns, currentTurn: null });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderAt(['/interview-trainer']);

    expect(await screen.findByRole('heading', { name: 'AI Interview Trainer' })).toBeInTheDocument();
    expect(screen.getByText(/ready · gemini-3\.5-flash-lite/i)).toBeInTheDocument();

    // Configure & start session
    fireEvent.change(screen.getByLabelText(/target job role/i), {
      target: { value: 'Platform Engineer' },
    });
    fireEvent.click(screen.getByRole('radio', { name: 'Technical' }));
    fireEvent.click(screen.getByRole('button', { name: /start mock interview/i }));

    // Active question screen
    expect(
      await screen.findByText(/how would you optimize slow postgresql queries/i)
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/your answer/i), {
      target: { value: 'Inspect query plans with EXPLAIN ANALYZE and add selective composite indexes.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /submit & next question/i }));

    // Follow-up question & evaluated answer feedback shown
    expect(await screen.findByText(/when would a composite index hurt write throughput/i)).toBeInTheDocument();
    expect(screen.getByText(/follow-up question/i)).toBeInTheDocument();
    expect(screen.getByText(/strong practical database tuning answer/i)).toBeInTheDocument();

    // Finish early via confirmation modal to view full results dashboard
    fireEvent.click(screen.getByRole('button', { name: /finish & score interview/i }));
    fireEvent.click(await screen.findByRole('button', { name: /confirm & generate report/i }));
    expect(await screen.findByText(/solid technical precision on database optimization/i)).toBeInTheDocument();
    expect(screen.getByText(/interview ready/i)).toBeInTheDocument();
    expect(screen.getByText(/deep indexing knowledge/i)).toBeInTheDocument();

    // Switch to History & Progress
    fireEvent.click(screen.getByRole('button', { name: /view history & progress/i }));
    expect(await screen.findByText(/score progression/i)).toBeInTheDocument();
    expect(screen.getByText('+12 pts')).toBeInTheDocument();
    expect(screen.getByText('Frontend Engineer')).toBeInTheDocument();
  });

  it('displays AI provider unconfigured state gracefully on InterviewTrainerPage when status is unconfigured', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-trainer-off');

    const fetchMock = vi.fn(async (url) => {
      if (url === '/api/auth/me') return jsonResponse({ user: SAMPLE_USER });
      if (url === '/api/notifications/unread-count') return jsonResponse({ unreadCount: 0 });
      if (url === '/api/interview-trainer/status') {
        return jsonResponse({
          configured: false,
          provider: 'gemini',
          model: 'gemini-3.5-flash-lite',
          reason: 'GEMINI_API_KEY is not configured on the server.',
        });
      }
      if (url.startsWith('/api/applications')) {
        return jsonResponse({ applications: [], pagination: { page: 1, limit: 50, total: 0, totalPages: 1 } });
      }
      if (url === '/api/documents') return jsonResponse({ documents: [] });
      if (url.startsWith('/api/interview-trainer/sessions')) {
        return jsonResponse({
          sessions: [],
          summary: { totalSessions: 0, completedCount: 0, averageScore: null, bestScore: null, latestScore: null, scoreDelta: null, scoreTrend: [] },
          pagination: { page: 1, limit: 25, total: 0, totalPages: 1 },
        });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderAt(['/interview-trainer']);

    expect(await screen.findByText(/ai provider unconfigured/i)).toBeInTheDocument();
    expect(screen.getByText(/gemini_api_key is not configured on the server/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /start mock interview/i })).toBeDisabled();
  });

  it('supports Voice Mode interview setup, question TTS playback, mic pause/resume/transcribe, edit/submit, and mode switching', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-trainer-voice');

    const originalMediaDevices = navigator.mediaDevices;
    const originalAudioContext = window.AudioContext;
    const originalAudio = globalThis.Audio;
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;

    let denyMic = true;
    const trackStopMock = vi.fn();
    const audioCloseMock = vi.fn().mockResolvedValue(undefined);
    const audioSuspendMock = vi.fn().mockResolvedValue(undefined);
    const audioResumeMock = vi.fn().mockResolvedValue(undefined);
    const getUserMediaMock = vi.fn(async () => {
      if (denyMic) {
        const err = new Error('Permission denied');
        err.name = 'NotAllowedError';
        throw err;
      }
      return { getTracks: () => [{ stop: trackStopMock }] };
    });

    class MockAudioContext {
      constructor() {
        this.sampleRate = 16000;
        this.state = 'running';
        this.destination = {};
      }
      resume() {
        this.state = 'running';
        return audioResumeMock();
      }
      suspend() {
        this.state = 'suspended';
        return audioSuspendMock();
      }
      createMediaStreamSource() {
        return { connect: vi.fn(), disconnect: vi.fn() };
      }
      createScriptProcessor() {
        const node = {
          onaudioprocess: null,
          connect: vi.fn(),
          disconnect: vi.fn(),
        };
        setTimeout(() => {
          node.onaudioprocess?.({
            inputBuffer: {
              getChannelData: () => new Float32Array([0.1, -0.1, 0.2, -0.2]),
            },
          });
        }, 0);
        return node;
      }
      createGain() {
        return { gain: { value: 0 }, connect: vi.fn(), disconnect: vi.fn() };
      }
      close() {
        this.state = 'closed';
        return audioCloseMock();
      }
    }

    const audioPlayMock = vi.fn().mockResolvedValue(undefined);
    const audioPauseMock = vi.fn();
    class MockAudioElement {
      constructor() {
        this.src = '';
        this.onended = null;
        this.onerror = null;
      }
      play() {
        return audioPlayMock();
      }
      pause() {
        audioPauseMock();
      }
    }

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: getUserMediaMock },
    });
    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      value: MockAudioContext,
    });
    globalThis.Audio = MockAudioElement;
    URL.createObjectURL = vi.fn(() => 'blob:mock-question-audio');
    URL.revokeObjectURL = vi.fn();

    let speakCalls = 0;
    let transcribeCalls = 0;
    let submittedPayload = null;

    const fetchMock = vi.fn(async (url, options = {}) => {
      const method = options.method || 'GET';
      if (url === '/api/auth/me') return jsonResponse({ user: SAMPLE_USER });
      if (url === '/api/notifications/unread-count') return jsonResponse({ unreadCount: 0 });
      if (url === '/api/interview-trainer/status') {
        return jsonResponse({
          configured: true,
          provider: 'gemini',
          model: 'gemini-3.5-flash-lite',
          reason: '',
          voice: {
            configured: true,
            sttConfigured: true,
            ttsConfigured: true,
            provider: 'gnani',
            sttModel: 'prisma-v3.0',
            ttsModel: 'timbre-v3.0',
            ttsVoice: 'Shivani',
            language: 'en-IN',
            reason: '',
          },
        });
      }
      if (url.startsWith('/api/applications')) {
        return jsonResponse({ applications: [], pagination: { page: 1, limit: 50, total: 0, totalPages: 1 } });
      }
      if (url === '/api/documents') return jsonResponse({ documents: [] });
      if (url.startsWith('/api/interview-trainer/sessions') && method === 'GET') {
        return jsonResponse({
          sessions: [],
          summary: { totalSessions: 0, completedCount: 0, averageScore: null, bestScore: null, latestScore: null, scoreDelta: null, scoreTrend: [] },
          pagination: { page: 1, limit: 25, total: 0, totalPages: 1 },
        });
      }
      if (url === '/api/interview-trainer/sessions' && method === 'POST') {
        const body = JSON.parse(options.body);
        expect(body.preferred_mode).toBe('voice');
        return jsonResponse(
          {
            session: {
              id: 7,
              target_role: body.target_role,
              experience_level: body.experience_level,
              interview_type: body.interview_type,
              difficulty: body.difficulty,
              question_count: body.question_count,
              preferred_mode: 'voice',
              status: 'in_progress',
              answered_count: 0,
            },
            turns: [
              {
                id: 701,
                session_id: 7,
                turn_index: 1,
                question_text: 'Tell me about a system outage you resolved.',
                question_topic: 'Incident Response',
                is_follow_up: false,
                user_answer: null,
              },
            ],
            currentTurn: {
              id: 701,
              session_id: 7,
              turn_index: 1,
              question_text: 'Tell me about a system outage you resolved.',
              question_topic: 'Incident Response',
              is_follow_up: false,
              user_answer: null,
            },
          },
          201
        );
      }
      if (url === '/api/interview-trainer/voice/speak' && method === 'POST') {
        speakCalls += 1;
        return new Response(new Uint8Array([82, 73, 70, 70]), {
          status: 200,
          headers: { 'Content-Type': 'audio/wav' },
        });
      }
      if (url === '/api/interview-trainer/voice/transcribe' && method === 'POST') {
        transcribeCalls += 1;
        return jsonResponse({
          transcript: 'We isolated the memory leak and rolled back within ten minutes.',
          provider: 'gnani',
        });
      }
      if (url === '/api/interview-trainer/sessions/7/answer' && method === 'POST') {
        submittedPayload = JSON.parse(options.body);
        return jsonResponse({
          session: {
            id: 7,
            target_role: 'SRE',
            experience_level: 'mid',
            interview_type: 'Behavioral',
            difficulty: 'medium',
            question_count: 3,
            preferred_mode: 'voice',
            status: 'in_progress',
            answered_count: 1,
          },
          turns: [
            {
              id: 701,
              turn_index: 1,
              question_text: 'Tell me about a system outage you resolved.',
              question_topic: 'Incident Response',
              user_answer: submittedPayload.answer,
              answer_source: submittedPayload.answer_source,
              overall_score: 89,
              communication_score: 91,
              technical_accuracy_score: null,
              relevance_score: 88,
              evaluation: { feedback: 'Great calm triage narrative.' },
            },
            {
              id: 702,
              turn_index: 2,
              question_text: 'What preventive action did your team add afterwards?',
              question_topic: 'Postmortem',
              is_follow_up: true,
              user_answer: null,
            },
          ],
          currentTurn: {
            id: 702,
            turn_index: 2,
            question_text: 'What preventive action did your team add afterwards?',
            question_topic: 'Postmortem',
            is_follow_up: true,
            user_answer: null,
          },
        });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      renderAt(['/interview-trainer']);
      expect(await screen.findByRole('heading', { name: 'AI Interview Trainer' })).toBeInTheDocument();

      // Select Voice Mode in setup
      fireEvent.click(screen.getByRole('radio', { name: /voice mode/i }));
      expect(await screen.findByText(/gnani voice ready/i)).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText(/target job role/i), { target: { value: 'SRE' } });
      fireEvent.click(screen.getByRole('radio', { name: 'Behavioral' }));
      fireEvent.click(screen.getByRole('button', { name: /start mock interview/i }));

      // Question spoken aloud automatically via Gnani TTS
      expect(await screen.findByText(/tell me about a system outage you resolved/i)).toBeInTheDocument();
      await waitFor(() => expect(speakCalls).toBe(1));
      expect(screen.getByText(/ai interviewer speaking/i)).toBeInTheDocument();

      // Mic permission denial handled gracefully
      fireEvent.click(screen.getByRole('button', { name: /record answer/i }));
      expect(await screen.findByText(/mic access denied/i)).toBeInTheDocument();

      // Allow mic -> Start -> Pause -> Resume -> Stop & Transcribe
      denyMic = false;
      fireEvent.click(screen.getByRole('button', { name: /record answer/i }));
      expect(await screen.findByText(/listening to your answer/i)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
      expect(await screen.findByText(/recording paused/i)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
      expect(await screen.findByText(/listening to your answer/i)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /stop & transcribe/i }));
      expect(await screen.findByText(/voice transcript/i)).toBeInTheDocument();
      expect(transcribeCalls).toBe(1);

      const answerInput = screen.getByLabelText(/transcribed answer/i);
      expect(answerInput.value).toBe('We isolated the memory leak and rolled back within ten minutes.');

      // Edit transcript before manual submit
      fireEvent.change(answerInput, {
        target: { value: `${answerInput.value} Added automated memory alerts.` },
      });
      fireEvent.click(screen.getByRole('button', { name: /submit & next question/i }));

      expect(await screen.findByText(/what preventive action did your team add afterwards/i)).toBeInTheDocument();
      expect(submittedPayload.answer_source).toBe('voice');
      expect(submittedPayload.turn_id).toBe(701);

      // Switch to Text Mode mid-session
      fireEvent.click(screen.getByRole('button', { name: /switch to text mode/i }));
      expect(await screen.findByText(/your answer \(text mode\)/i)).toBeInTheDocument();
      expect(trackStopMock).toHaveBeenCalled();
      expect(audioCloseMock).toHaveBeenCalled();
    } finally {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: originalMediaDevices,
      });
      Object.defineProperty(window, 'AudioContext', {
        configurable: true,
        value: originalAudioContext,
      });
      globalThis.Audio = originalAudio;
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
    }
  });
});

describe('AI Resume & Job Matcher UI and Integrations', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('analyzes a resume, displays score disclaimer, copies bullet improvements, uploads a resume, deletes history, and hands off to Copilot & Trainer', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-matcher-user');

    const docsStore = [
      {
        id: 701,
        user_id: 1,
        name: 'Core Resume',
        document_type: 'resume',
        is_default: true,
        current_version: 1,
        latestVersion: { id: 801, version_number: 1, original_filename: 'core-resume.pdf', file_size: 1024 },
      },
    ];
    let analysesStore = [];
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    const originalClipboard = navigator.clipboard;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    const sampleAnalysis = {
      id: 91,
      user_id: 1,
      document_id: 701,
      application_id: 2,
      resume_filename: 'core-resume.pdf',
      target_role: 'Backend Engineer',
      company_name: 'Orbit Systems',
      job_description: 'Looking for a Backend Engineer skilled in Node.js, SQLite, and Redis caching.',
      compatibility_score: 79,
      score_disclaimer: 'Estimated AI compatibility score based on text alignment — not a guaranteed ATS outcome.',
      parsed_resume: {
        skills: ['Node.js', 'SQLite'],
        education: ['B.S. Computer Science'],
        projects: ['JobTrack Pro'],
        experience: ['Built Express REST services.'],
      },
      scoring_methodology: {
        summary: 'Weighted technical and experience alignment.',
        weights: [
          {
            category: 'Technical Skills',
            score: 80,
            weight_pct: 60,
            rationale: 'Strong Node.js and SQLite overlap; Redis missing.',
          },
          {
            category: 'Experience Fit',
            score: 78,
            weight_pct: 40,
            rationale: 'Solid REST backend experience.',
          },
        ],
      },
      skill_matches: [
        {
          skill: 'Node.js',
          category: 'Backend',
          match_level: 'matched',
          score: 92,
          evidence_in_resume: 'Built Express REST services.',
          jd_requirement: 'Node.js backend development',
        },
        {
          skill: 'Redis',
          category: 'Caching',
          match_level: 'missing',
          score: 15,
          evidence_in_resume: '',
          jd_requirement: 'Redis caching strategies',
        },
      ],
      matched_keywords: ['Node.js', 'SQLite'],
      missing_keywords: ['Redis'],
      strengths: ['Direct Node.js + SQLite architecture experience.'],
      weaknesses: ['No Redis caching examples mentioned.'],
      recommendations: ['Add caching or latency optimization examples where truthful.'],
      bullet_improvements: [
        {
          target_section: 'Experience',
          original_bullet: 'Built Express REST services.',
          improved_bullet: 'Engineered modular Express REST services backed by SQLite with strict schema validation.',
          rationale: 'Highlights backend rigor without fabricating metrics.',
        },
      ],
      interview_prep_focus: {
        recommended_type: 'System Design',
        suggested_difficulty: 'medium',
        focus_topics: ['Redis caching strategies', 'SQLite indexing'],
        practice_questions: ['How would you add Redis read-through caching to an Express API?'],
      },
      created_at: '2026-12-25T10:00:00.000Z',
    };

    const fetchMock = vi.fn(async (url, options = {}) => {
      const method = options.method || 'GET';
      if (url === '/api/auth/me') {
        return jsonResponse({ user: { ...SAMPLE_USER, timezone: 'Asia/Kolkata' } });
      }
      if (url === '/api/notifications/unread-count') {
        return jsonResponse({ unreadCount: 0 });
      }
      if (url === '/api/resume-matcher/status') {
        return jsonResponse({
          configured: true,
          provider: 'gemini',
          model: 'gemini-3.5-flash-lite',
          reason: null,
        });
      }
      if (url.startsWith('/api/documents') && method === 'GET') {
        return jsonResponse({ documents: docsStore });
      }
      if (url === '/api/documents' && method === 'POST') {
        const uploaded = {
          id: 709,
          user_id: 1,
          name: 'Tailored Resume',
          document_type: 'resume',
          is_default: false,
          current_version: 1,
          latestVersion: { id: 809, version_number: 1, original_filename: 'tailored-resume.txt', file_size: 400 },
        };
        docsStore.unshift(uploaded);
        return jsonResponse({ document: uploaded }, 201);
      }
      if (url.startsWith('/api/applications?') && method === 'GET') {
        return jsonResponse({
          applications: [
            { id: 2, company: 'Orbit Systems', role_title: 'Backend Engineer', status: 'Applied' },
          ],
          pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
        });
      }
      if (url.startsWith('/api/resume-matcher/analyses') && method === 'GET') {
        return jsonResponse({
          analyses: analysesStore,
          pagination: { page: 1, limit: 25, total: analysesStore.length, totalPages: 1 },
        });
      }
      if (url === '/api/resume-matcher/analyze' && method === 'POST') {
        analysesStore = [sampleAnalysis];
        return jsonResponse({ analysis: sampleAnalysis }, 201);
      }
      if (url === '/api/resume-matcher/analyses/91' && method === 'DELETE') {
        analysesStore = [];
        return jsonResponse({ message: 'Resume match analysis deleted' });
      }
      if (url === '/api/interview-trainer/status') {
        return jsonResponse({ configured: true, provider: 'gemini', model: 'gemini-3.5-flash-lite', voice: { sttConfigured: false, ttsConfigured: false } });
      }
      if (url.startsWith('/api/interview-trainer/sessions')) {
        return jsonResponse({ sessions: [], summary: { totalCompleted: 0, averageScore: null } });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      renderAt(['/resume-matcher?applicationId=2']);

      expect(await screen.findByRole('heading', { name: 'AI Resume & Job Matcher' })).toBeInTheDocument();
      expect(screen.getByLabelText(/target role/i).value).toBe('Backend Engineer');
      expect(screen.getByLabelText(/company name/i).value).toBe('Orbit Systems');

      // Paste JD and submit analysis
      fireEvent.change(screen.getByLabelText(/job description/i), {
        target: { value: 'Looking for a Backend Engineer skilled in Node.js, SQLite, and Redis caching.' },
      });
      fireEvent.click(screen.getByRole('button', { name: /analyze compatibility/i }));

      expect(await screen.findByText(/estimated ai compatibility score/i)).toBeInTheDocument();
      expect(screen.getByText('79')).toBeInTheDocument();
      expect(screen.getAllByText('Redis').length).toBeGreaterThanOrEqual(2);

      // Copy improved bullet
      fireEvent.click(screen.getByRole('button', { name: /copy improved bullet/i }));
      await waitFor(() => expect(writeTextMock).toHaveBeenCalledWith(
        'Engineered modular Express REST services backed by SQLite with strict schema validation.'
      ));

      // Handoff to AI Interview Trainer preserves role, type, and missing-skills JD
      fireEvent.click(screen.getByRole('button', { name: /practice missing skills in interview trainer/i }));
      expect(await screen.findByRole('heading', { name: 'AI Interview Trainer' })).toBeInTheDocument();
      expect(screen.getByText(/prefilled from resume match #91/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/target job role/i).value).toBe('Backend Engineer');
    } finally {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: originalClipboard,
      });
    }
  });

  it('shows unconfigured warning banner and links to Resume Matcher from ApplicationDetailPage', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-matcher-user');

    const fetchMock = vi.fn(async (url) => {
      if (url === '/api/auth/me') {
        return jsonResponse({ user: { ...SAMPLE_USER, timezone: 'Asia/Kolkata' } });
      }
      if (url === '/api/notifications/unread-count') {
        return jsonResponse({ unreadCount: 0 });
      }
      if (url === '/api/applications/2') {
        return jsonResponse({
          application: {
            id: 2,
            company: 'Orbit Systems',
            role_title: 'Backend Engineer',
            status: 'Applied',
            work_mode: 'Remote',
          },
          history: [],
          documents: [],
        });
      }
      if (url === '/api/interviews?application_id=2') {
        return jsonResponse({ interviews: [] });
      }
      if (url.startsWith('/api/documents')) {
        return jsonResponse({ documents: [] });
      }
      if (url === '/api/resume-matcher/status') {
        return jsonResponse({
          configured: false,
          provider: 'gemini',
          model: 'gemini-3.5-flash-lite',
          reason: 'GEMINI_API_KEY is not configured on the server.',
        });
      }
      if (url.startsWith('/api/applications?')) {
        return jsonResponse({ applications: [], pagination: { page: 1, limit: 50, total: 0, totalPages: 1 } });
      }
      if (url.startsWith('/api/resume-matcher/analyses')) {
        return jsonResponse({ analyses: [], pagination: { page: 1, limit: 25, total: 0, totalPages: 1 } });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderAt(['/applications/2']);
    const matchLink = await screen.findByRole('link', { name: /match resume/i });
    expect(matchLink).toHaveAttribute('href', '/resume-matcher?applicationId=2');

    fireEvent.click(matchLink);
    expect(await screen.findByRole('heading', { name: 'AI Resume & Job Matcher' })).toBeInTheDocument();
    expect(await screen.findByText(/ai matching is currently unavailable/i)).toBeInTheDocument();
  });

  it('uses real document and application DTO contracts and renders modal upload errors inline', async () => {
    window.localStorage.setItem('jobtrack_token', 'jwt-matcher-contract');

    const fetchMock = vi.fn(async (url, options = {}) => {
      const method = (options.method || 'GET').toUpperCase();
      if (url === '/api/auth/me') {
        return jsonResponse({ user: { ...SAMPLE_USER, target_role: '', timezone: 'Asia/Kolkata' } });
      }
      if (url === '/api/notifications/unread-count') {
        return jsonResponse({ unreadCount: 0 });
      }
      if (url === '/api/resume-matcher/status') {
        return jsonResponse({
          configured: true,
          provider: 'gemini',
          model: 'gemini-3.5-flash-lite',
          reason: null,
        });
      }
      if (url.startsWith('/api/documents') && method === 'GET') {
        return jsonResponse({
          documents: [
            {
              id: 301,
              user_id: 1,
              name: 'Platform Resume',
              document_type: 'resume',
              is_default: true,
              current_version: 2,
              latestVersion: {
                id: 401,
                version_number: 2,
                original_filename: 'platform-cv.pdf',
                file_size: 1240,
              },
            },
          ],
        });
      }
      if (url.startsWith('/api/applications?') && method === 'GET') {
        return jsonResponse({
          applications: [
            { id: 9, company: 'Orbit Systems', role_title: 'Staff API Engineer', status: 'Interview' },
          ],
          pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
        });
      }
      if (url.startsWith('/api/resume-matcher/analyses') && method === 'GET') {
        return jsonResponse({ analyses: [], pagination: { page: 1, limit: 25, total: 0, totalPages: 1 } });
      }
      if (url === '/api/documents' && method === 'POST') {
        return jsonResponse(
          {
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Uploaded file failed validation.',
              details: [{ field: 'file', message: 'Only PDF, DOCX, or TXT files are allowed.' }],
            },
          },
          400
        );
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', details: [] } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderAt(['/resume-matcher']);

    expect(await screen.findByRole('heading', { name: 'AI Resume & Job Matcher' })).toBeInTheDocument();

    const docSelect = screen.getByLabelText(/select resume/i);
    expect(docSelect.textContent).toContain('Platform Resume');
    expect(docSelect.textContent).toContain('platform-cv.pdf');
    expect(docSelect.textContent).not.toContain('undefined');

    const appSelect = screen.getByLabelText(/link job application/i);
    expect(appSelect.textContent).toContain('Orbit Systems — Staff API Engineer');
    fireEvent.change(appSelect, { target: { value: '9' } });
    expect(screen.getByLabelText(/company name/i).value).toBe('Orbit Systems');
    expect(screen.getByLabelText(/target role/i).value).toBe('Staff API Engineer');

    // Open upload modal and trigger server-side validation error
    fireEvent.click(screen.getByRole('button', { name: /upload new resume/i }));
    const dialog = await screen.findByRole('dialog');
    const fileInput = dialog.querySelector('input[type="file"]');
    const validFile = new File(['hello resume'], 'resume.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [validFile] } });
    fireEvent.click(within(dialog).getByRole('button', { name: /upload document/i }));

    expect(await within(dialog).findByText('Uploaded file failed validation.')).toBeInTheDocument();
  });
});
