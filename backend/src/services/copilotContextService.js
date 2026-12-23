import { AppError } from '../middleware/errorHandler.js';
import { getAnalyticsDistribution, getAnalyticsSummary } from './analyticsService.js';
import { getApplicationById, listApplications } from './applicationService.js';
import { getUpcomingFollowUps } from './contactService.js';
import { getDocumentDownloadInfo, listDocuments } from './documentService.js';
import { extractTextFromDocumentFile } from './documentTextService.js';
import { getUpcomingInterviews, listInterviews } from './interviewService.js';

const MAX_RECENT_APPLICATIONS = 20;
const MAX_INTERVIEWS = 10;
const MAX_FOLLOW_UPS = 8;
const MAX_NOTE_CHARS = 300;

function truncateText(value, maxChars = MAX_NOTE_CHARS) {
  const str = String(value ?? '').trim();
  if (!str) return '';
  if (str.length <= maxChars) return str;
  return `${str.slice(0, maxChars - 3)}...`;
}

/**
 * Safely extracts text preview from an owned PDF, DOCX, TXT, or MD document without path traversal.
 *
 * @param {object} params
 * @param {import('node:sqlite').DatabaseSync} params.db
 * @param {number} params.userId
 * @param {number} params.documentId
 * @param {string} params.uploadDir
 * @param {object} [params.extractionOptions]
 */
export async function extractOwnedDocumentText({
  db,
  userId,
  documentId,
  uploadDir,
  extractionOptions = {},
}) {
  const info = getDocumentDownloadInfo(db, userId, documentId, { uploadDir });
  const extracted = await extractTextFromDocumentFile({
    filePath: info.filePath,
    mimeType: info.mimeType,
    originalFilename: info.originalFilename,
    ...extractionOptions,
  });

  return {
    documentId,
    originalFilename: info.originalFilename,
    mimeType: info.mimeType,
    supported: extracted.supported,
    status: extracted.status,
    text: extracted.text,
    truncated: extracted.truncated,
    pagesProcessed: extracted.pagesProcessed,
    totalPages: extracted.totalPages,
    note: extracted.note,
  };
}

function getSafeUserProfile(db, userId) {
  const row = db
    .prepare(
      `SELECT id, name, target_role, location, timezone
       FROM users
       WHERE id = ?`
    )
    .get(userId);

  if (!row) {
    return null;
  }

  return {
    name: String(row.name || ''),
    target_role: String(row.target_role || ''),
    location: String(row.location || ''),
    timezone: String(row.timezone || 'Asia/Kolkata'),
  };
}

function compactApplication(app) {
  return {
    id: app.id,
    company: app.company,
    role_title: app.role_title,
    status: app.status,
    applied_date: app.applied_date,
    work_mode: app.work_mode,
    location: app.location,
    salary_min: app.salary_min,
    salary_max: app.salary_max,
    source: app.source,
    notes: truncateText(app.notes, MAX_NOTE_CHARS),
    updated_at: app.updated_at,
  };
}

function compactInterview(interview) {
  const checklist = Array.isArray(interview.prep_checklist) ? interview.prep_checklist : [];
  const doneCount = checklist.filter((item) => item.done).length;
  return {
    id: interview.id,
    application_id: interview.application_id,
    company: interview.company,
    role_title: interview.role_title,
    interview_type: interview.interview_type,
    status: interview.status,
    scheduled_date: interview.scheduled_date,
    scheduled_time: interview.scheduled_time,
    duration_minutes: interview.duration_minutes,
    interviewer_name: interview.interviewer_name,
    prep_progress: `${doneCount}/${checklist.length}`,
    pending_prep_items: checklist
      .filter((item) => !item.done)
      .slice(0, 5)
      .map((item) => item.label),
    questions: truncateText(interview.questions, MAX_NOTE_CHARS),
    feedback: truncateText(interview.feedback, MAX_NOTE_CHARS),
    notes: truncateText(interview.notes, MAX_NOTE_CHARS),
  };
}

/**
 * Builds a strictly user-scoped career snapshot using existing SQLite services.
 * Verifies ownership if `focusApplicationId` or `documentId` is provided.
 * Throws 422 DOCUMENT_EXTRACTION_FAILED if an explicitly requested `documentId` cannot be read/extracted.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {number} userId
 * @param {{ focusApplicationId?: number, documentId?: number, uploadDir: string, extractionOptions?: object }} options
 */
export async function buildCareerContext(
  db,
  userId,
  { focusApplicationId, documentId, uploadDir, extractionOptions = {} }
) {
  const profile = getSafeUserProfile(db, userId);
  const summary = getAnalyticsSummary(db, userId);
  const { distribution, workModes } = getAnalyticsDistribution(db, userId);

  const { applications, pagination } = listApplications(db, userId, {
    limit: MAX_RECENT_APPLICATIONS,
    page: 1,
    sort_by: 'updated_at',
    sort_order: 'desc',
  });

  let focusedApplication = null;
  if (focusApplicationId !== undefined) {
    const detail = getApplicationById(db, userId, focusApplicationId);
    focusedApplication = {
      application: compactApplication(detail.application),
      recentHistory: detail.history.slice(0, 8).map((entry) => ({
        from_status: entry.from_status,
        to_status: entry.to_status,
        note: truncateText(entry.note, 160),
        changed_at: entry.changed_at,
      })),
      linkedDocuments: detail.documents.map((doc) => ({
        id: doc.id,
        name: doc.name,
        document_type: doc.document_type,
        current_version: doc.current_version,
      })),
      linkedContacts: detail.contacts.map((contact) => ({
        id: contact.id,
        name: contact.name,
        company: contact.company,
        designation: contact.designation,
        status: contact.status,
        next_follow_up_date: contact.next_follow_up_date,
      })),
    };
  }

  const { interviews: upcomingInterviews } = getUpcomingInterviews(db, userId, { limit: 6 });
  const { interviews: allInterviews } = listInterviews(db, userId, {});
  const recentOrOtherInterviews = allInterviews
    .filter((item) => !upcomingInterviews.some((up) => up.id === item.id))
    .slice(0, Math.max(0, MAX_INTERVIEWS - upcomingInterviews.length));

  const { contacts: upcomingFollowUps } = getUpcomingFollowUps(db, userId, {
    limit: MAX_FOLLOW_UPS,
  });

  const { documents } = listDocuments(db, userId, {});
  const documentSummaries = documents.slice(0, 15).map((doc) => ({
    id: doc.id,
    name: doc.name,
    document_type: doc.document_type,
    is_default: doc.is_default,
    current_version: doc.current_version,
    original_filename: doc.latestVersion?.original_filename || '',
    mime_type: doc.latestVersion?.mime_type || '',
    file_size: doc.latestVersion?.file_size || 0,
    linkedApplicationsCount: doc.linkedApplicationsCount,
  }));

  let resumeExcerpt = null;
  const targetDocId =
    documentId !== undefined
      ? documentId
      : documents.find((doc) => doc.document_type === 'resume' && doc.is_default)?.id;

  if (targetDocId !== undefined) {
    try {
      resumeExcerpt = await extractOwnedDocumentText({
        db,
        userId,
        documentId: targetDocId,
        uploadDir,
        extractionOptions,
      });
    } catch (err) {
      if (documentId !== undefined) {
        throw err;
      }
      resumeExcerpt = null;
    }

    if (documentId !== undefined && resumeExcerpt && resumeExcerpt.status !== 'extracted') {
      throw new AppError(422, 'DOCUMENT_EXTRACTION_FAILED', resumeExcerpt.note, [
        {
          field: 'documentId',
          message: resumeExcerpt.note,
          reason: resumeExcerpt.status,
        },
      ]);
    }
  }

  return {
    profile,
    analytics: {
      summary,
      distribution,
      workModes,
    },
    applicationsTotal: pagination.total,
    recentApplications: applications.map(compactApplication),
    focusedApplication,
    upcomingInterviews: upcomingInterviews.map(compactInterview),
    otherInterviews: recentOrOtherInterviews.map(compactInterview),
    upcomingFollowUps: upcomingFollowUps.map((contact) => ({
      id: contact.id,
      name: contact.name,
      company: contact.company,
      designation: contact.designation,
      status: contact.status,
      next_follow_up_date: contact.next_follow_up_date,
      last_contacted_at: contact.last_contacted_at,
    })),
    documents: documentSummaries,
    resumeExcerpt,
  };
}

/**
 * Generates deterministic, contextual starter questions from real user data without an AI call.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {number} userId
 * @returns {{ suggestions: string[] }}
 */
export function buildCopilotSuggestions(db, userId) {
  const summary = getAnalyticsSummary(db, userId);
  const { applications } = listApplications(db, userId, {
    limit: 5,
    page: 1,
    sort_by: 'updated_at',
    sort_order: 'desc',
  });
  const { interviews: upcomingInterviews } = getUpcomingInterviews(db, userId, { limit: 3 });
  const { contacts: upcomingFollowUps } = getUpcomingFollowUps(db, userId, { limit: 3 });
  const { documents } = listDocuments(db, userId, {});
  const hasResume = documents.some((doc) => doc.document_type === 'resume');

  if (summary.totalApplications === 0) {
    const emptySuggestions = [
      'How should I structure my job search pipeline in Job Track Pro?',
      'What metrics matter most once I start logging applications?',
      'Give me a checklist to prepare for technical and behavioral interviews.',
    ];
    if (hasResume) {
      emptySuggestions.push('Compare my resume with a job description and suggest improvements');
    }
    return { suggestions: emptySuggestions };
  }

  const suggestions = [];

  if (upcomingInterviews.length > 0) {
    const next = upcomingInterviews[0];
    suggestions.push(
      `Prep me for my ${next.interview_type} interview at ${next.company} (${next.role_title})`
    );
  } else {
    suggestions.push('How can I improve my interview conversion rate based on my pipeline?');
  }

  const appliedApp = applications.find((app) => app.status === 'Applied');
  if (appliedApp) {
    suggestions.push(
      `Draft a follow-up email for my ${appliedApp.role_title} application at ${appliedApp.company}`
    );
  } else if (upcomingFollowUps.length > 0) {
    const contact = upcomingFollowUps[0];
    suggestions.push(
      `Draft a recruiter follow-up message for ${contact.name} at ${contact.company}`
    );
  } else {
    suggestions.push('Which applications should I follow up on next?');
  }

  if (hasResume) {
    suggestions.push('Compare my resume with a job description and suggest improvements');
  } else {
    suggestions.push('Analyze my application statuses, response rate, and top next steps');
  }

  return { suggestions: suggestions.slice(0, 4) };
}
