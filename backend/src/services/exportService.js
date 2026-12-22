import PDFDocument from 'pdfkit';
import { toCsv } from '../utils/csv.js';
import {
  DEFAULT_TIMEZONE,
  getLocalDateInTimeZone,
  getLocalDateTimeInTimeZone,
  isValidTimeZone,
} from '../utils/timezone.js';
import {
  getAnalyticsDistribution,
  getAnalyticsSummary,
  getAnalyticsTrends,
} from './analyticsService.js';

const APP_STATUS_LIST = [
  'Saved',
  'Applied',
  'Interviewing',
  'Offer',
  'Rejected',
  'Withdrawn',
];

const INTERVIEW_STATUS_LIST = ['upcoming', 'completed', 'missed', 'cancelled'];

function escapeLikePattern(value) {
  return value.replace(/[\\%_]/g, '\\$&');
}

function resolveUserContext(db, user) {
  let tz = user?.timezone;
  if (!isValidTimeZone(tz) && user?.id) {
    const row = db.prepare('SELECT timezone FROM users WHERE id = ?').get(user.id);
    tz = row?.timezone;
  }
  const timezone = isValidTimeZone(tz) ? tz.trim() : DEFAULT_TIMEZONE;
  const now = new Date();
  const fileDate = getLocalDateInTimeZone(timezone, now);
  const { date, time } = getLocalDateTimeInTimeZone(timezone, now);
  return {
    timezone,
    fileDate,
    generatedAtLabel: `${date} ${time} (${timezone})`,
    candidateName: String(user?.name || 'Candidate'),
    candidateEmail: String(user?.email || ''),
  };
}

function formatFilterSummary(pairs) {
  const active = pairs
    .filter(([, val]) => val !== undefined && val !== null && String(val).trim() !== '')
    .map(([label, val]) => `${label}: ${val}`);
  return active.length > 0 ? active.join('  |  ') : 'None (all records)';
}

function parseChecklistProgress(raw) {
  let items = [];
  if (Array.isArray(raw)) {
    items = raw;
  } else if (typeof raw === 'string' && raw.trim() !== '') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        items = parsed;
      }
    } catch {
      items = [];
    }
  }
  if (items.length === 0) {
    return '0/0';
  }
  const doneCount = items.filter((item) => Boolean(item?.done)).length;
  const labels = items
    .map((item) => String(item?.label || '').trim())
    .filter(Boolean)
    .slice(0, 4)
    .join(', ');
  return labels ? `${doneCount}/${items.length} (${labels})` : `${doneCount}/${items.length}`;
}

function fetchFilteredApplications(db, userId, filters = {}) {
  const { from_date: fromDate, to_date: toDate, status, company, search } = filters;

  const conditions = ['user_id = ?'];
  const params = [userId];

  if (status) {
    conditions.push('status = ?');
    params.push(status);
  }

  if (company && company.trim() !== '') {
    conditions.push("company LIKE ? ESCAPE '\\'");
    params.push(`%${escapeLikePattern(company.trim())}%`);
  }

  if (search && search.trim() !== '') {
    const pattern = `%${escapeLikePattern(search.trim())}%`;
    conditions.push(
      "(company LIKE ? ESCAPE '\\' OR role_title LIKE ? ESCAPE '\\' OR location LIKE ? ESCAPE '\\' OR notes LIKE ? ESCAPE '\\')"
    );
    params.push(pattern, pattern, pattern, pattern);
  }

  if (fromDate) {
    conditions.push("COALESCE(applied_date, substr(created_at, 1, 10)) >= ?");
    params.push(fromDate);
  }

  if (toDate) {
    conditions.push("COALESCE(applied_date, substr(created_at, 1, 10)) <= ?");
    params.push(toDate);
  }

  return db
    .prepare(
      `SELECT
         id, company, role_title, status, applied_date, work_mode,
         location, salary_min, salary_max, source, job_url, notes,
         created_at, updated_at
       FROM job_applications
       WHERE ${conditions.join(' AND ')}
       ORDER BY COALESCE(applied_date, substr(created_at, 1, 10)) DESC, id DESC`
    )
    .all(...params)
    .map((row) => ({
      id: Number(row.id),
      company: String(row.company),
      role_title: String(row.role_title),
      status: String(row.status),
      applied_date: row.applied_date ?? '',
      work_mode: String(row.work_mode),
      location: String(row.location ?? ''),
      salary_min: row.salary_min ?? '',
      salary_max: row.salary_max ?? '',
      source: String(row.source ?? ''),
      job_url: String(row.job_url ?? ''),
      notes: String(row.notes ?? ''),
      created_at: String(row.created_at),
      updated_at: String(row.updated_at),
    }));
}

function fetchFilteredInterviews(db, userId, filters = {}) {
  const {
    from_date: fromDate,
    to_date: toDate,
    status,
    interview_type: interviewType,
    company,
    search,
  } = filters;

  const conditions = ['i.user_id = ?'];
  const params = [userId];

  if (status) {
    conditions.push('i.status = ?');
    params.push(status);
  }

  if (interviewType) {
    conditions.push('i.interview_type = ?');
    params.push(interviewType);
  }

  if (company && company.trim() !== '') {
    conditions.push("ja.company LIKE ? ESCAPE '\\'");
    params.push(`%${escapeLikePattern(company.trim())}%`);
  }

  if (search && search.trim() !== '') {
    const pattern = `%${escapeLikePattern(search.trim())}%`;
    conditions.push(
      "(ja.company LIKE ? ESCAPE '\\' OR ja.role_title LIKE ? ESCAPE '\\' OR i.interviewer_name LIKE ? ESCAPE '\\' OR i.location_or_link LIKE ? ESCAPE '\\' OR i.notes LIKE ? ESCAPE '\\' OR i.questions LIKE ? ESCAPE '\\')"
    );
    params.push(pattern, pattern, pattern, pattern, pattern, pattern);
  }

  if (fromDate) {
    conditions.push('i.scheduled_date >= ?');
    params.push(fromDate);
  }

  if (toDate) {
    conditions.push('i.scheduled_date <= ?');
    params.push(toDate);
  }

  return db
    .prepare(
      `SELECT
         i.id, ja.company, ja.role_title, i.interview_type, i.status,
         i.scheduled_date, i.scheduled_time, i.duration_minutes,
         i.interviewer_name, i.location_or_link, i.prep_checklist,
         i.questions, i.feedback, i.notes
       FROM interviews i
       INNER JOIN job_applications ja
         ON ja.id = i.application_id AND ja.user_id = i.user_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY i.scheduled_date ASC, i.scheduled_time ASC, i.id ASC`
    )
    .all(...params)
    .map((row) => ({
      id: Number(row.id),
      company: String(row.company),
      role_title: String(row.role_title),
      interview_type: String(row.interview_type),
      status: String(row.status),
      scheduled_date: String(row.scheduled_date),
      scheduled_time: String(row.scheduled_time),
      duration_minutes: Number(row.duration_minutes),
      interviewer_name: String(row.interviewer_name ?? ''),
      location_or_link: String(row.location_or_link ?? ''),
      checklist_progress: parseChecklistProgress(row.prep_checklist),
      questions: String(row.questions ?? ''),
      feedback: String(row.feedback ?? ''),
      notes: String(row.notes ?? ''),
    }));
}

function buildPdfBuffer(renderFn) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 40,
      bufferPages: true,
      info: {
        Title: 'Job Track Pro Report',
        Author: 'Job Track Pro',
      },
    });

    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));

    try {
      renderFn(doc);

      const pageRange = doc.bufferedPageRange();
      for (let i = 0; i < pageRange.count; i += 1) {
        doc.switchToPage(i);
        const footerY = doc.page.height - doc.page.margins.bottom + 10;
        doc
          .font('Helvetica')
          .fontSize(8)
          .fillColor('#64748b')
          .text(
            `Job Track Pro  •  Page ${i + 1} of ${pageRange.count}`,
            doc.page.margins.left,
            footerY,
            {
              width: doc.page.width - doc.page.margins.left - doc.page.margins.right,
              align: 'right',
            }
          );
      }

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

function renderReportHeader(doc, { title, ctx, filterText }) {
  const left = doc.page.margins.left;
  const contentWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;

  doc.save();
  doc.roundedRect(left, doc.y, contentWidth, 46, 6).fill('#4f46e5');
  doc
    .font('Helvetica-Bold')
    .fontSize(15)
    .fillColor('#ffffff')
    .text(`Job Track Pro — ${title}`, left + 14, doc.y + 14, {
      width: contentWidth - 28,
    });
  doc.restore();

  doc.y += 56;

  doc
    .font('Helvetica-Bold')
    .fontSize(9.5)
    .fillColor('#0f172a')
    .text(`Candidate: ${ctx.candidateName}`, left, doc.y, { continued: true })
    .font('Helvetica')
    .fillColor('#475569')
    .text(ctx.candidateEmail ? ` (${ctx.candidateEmail})` : '');

  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor('#475569')
    .text(`Generated: ${ctx.generatedAtLabel}`, left, doc.y + 2);

  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor('#475569')
    .text(`Active Filters: ${filterText}`, left, doc.y + 2, {
      width: contentWidth,
    });

  doc.moveDown(0.75);
}

function renderKpiCards(doc, items) {
  const left = doc.page.margins.left;
  const contentWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const gap = 8;
  const cardWidth = (contentWidth - gap * (items.length - 1)) / items.length;
  const cardHeight = 44;
  const startY = doc.y;

  items.forEach((item, index) => {
    const x = left + index * (cardWidth + gap);
    doc.save();
    doc.roundedRect(x, startY, cardWidth, cardHeight, 5).fillAndStroke('#f8fafc', '#e2e8f0');
    doc
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .fillColor('#64748b')
      .text(String(item.label).toUpperCase(), x + 8, startY + 7, {
        width: cardWidth - 16,
        ellipsis: true,
      });
    doc
      .font('Helvetica-Bold')
      .fontSize(13)
      .fillColor('#0f172a')
      .text(String(item.value), x + 8, startY + 20, {
        width: cardWidth - 16,
        ellipsis: true,
      });
    doc.restore();
  });

  doc.y = startY + cardHeight + 14;
}

function renderSectionHeading(doc, heading) {
  const left = doc.page.margins.left;
  const bottomLimit = doc.page.height - doc.page.margins.bottom - 50;
  if (doc.y > bottomLimit) {
    doc.addPage();
  }
  doc
    .font('Helvetica-Bold')
    .fontSize(11)
    .fillColor('#0f172a')
    .text(heading, left, doc.y);
  doc.moveDown(0.4);
}

function renderEmptyNotice(doc, message = 'No records matched the selected filters.') {
  const left = doc.page.margins.left;
  const contentWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const y = doc.y;
  doc.save();
  doc.roundedRect(left, y, contentWidth, 38, 5).fillAndStroke('#f8fafc', '#e2e8f0');
  doc
    .font('Helvetica')
    .fontSize(9.5)
    .fillColor('#475569')
    .text(message, left + 12, y + 13, { width: contentWidth - 24 });
  doc.restore();
  doc.y = y + 48;
}

function renderDataTable(doc, columns, rows) {
  const left = doc.page.margins.left;
  const contentWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const bottomLimit = doc.page.height - doc.page.margins.bottom - 26;
  const totalWeight = columns.reduce((sum, col) => sum + col.weight, 0);
  const colWidths = columns.map((col) => (col.weight / totalWeight) * contentWidth);

  const drawHeaderRow = () => {
    const headerHeight = 22;
    const y = doc.y;
    let x = left;
    doc.save();
    doc.rect(left, y, contentWidth, headerHeight).fill('#f1f5f9');
    doc.rect(left, y, contentWidth, headerHeight).strokeColor('#cbd5e1').lineWidth(0.5).stroke();
    columns.forEach((col, idx) => {
      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor('#334155')
        .text(col.header, x + 5, y + 7, {
          width: colWidths[idx] - 10,
          ellipsis: true,
        });
      x += colWidths[idx];
    });
    doc.restore();
    doc.y = y + headerHeight;
  };

  if (doc.y + 44 > bottomLimit) {
    doc.addPage();
  }
  drawHeaderRow();

  rows.forEach((row, rowIdx) => {
    doc.font('Helvetica').fontSize(8.2);
    const cellValues = columns.map((col) => {
      const raw = col.get ? col.get(row) : row[col.key];
      return raw === null || raw === undefined || raw === '' ? '—' : String(raw);
    });

    let maxCellHeight = 14;
    cellValues.forEach((val, idx) => {
      const h = doc.heightOfString(val, {
        width: colWidths[idx] - 10,
      });
      if (h > maxCellHeight) {
        maxCellHeight = h;
      }
    });

    const rowHeight = Math.min(80, Math.max(20, Math.ceil(maxCellHeight) + 10));

    if (doc.y + rowHeight > bottomLimit) {
      doc.addPage();
      drawHeaderRow();
    }

    const y = doc.y;
    doc.save();
    if (rowIdx % 2 === 1) {
      doc.rect(left, y, contentWidth, rowHeight).fill('#f8fafc');
    }
    doc.rect(left, y, contentWidth, rowHeight).strokeColor('#e2e8f0').lineWidth(0.5).stroke();

    let x = left;
    cellValues.forEach((val, idx) => {
      doc
        .font('Helvetica')
        .fontSize(8.2)
        .fillColor('#0f172a')
        .text(val, x + 5, y + 5, {
          width: colWidths[idx] - 10,
          height: rowHeight - 8,
          ellipsis: true,
        });
      x += colWidths[idx];
    });
    doc.restore();

    doc.y = y + rowHeight;
  });

  doc.moveDown(0.8);
}

export function exportApplicationsCsv(db, user, filters = {}) {
  const ctx = resolveUserContext(db, user);
  const rows = fetchFilteredApplications(db, user.id, filters);

  const columns = [
    { key: 'id', header: 'ID' },
    { key: 'company', header: 'Company' },
    { key: 'role_title', header: 'Role Title' },
    { key: 'status', header: 'Status' },
    { key: 'applied_date', header: 'Applied Date' },
    { key: 'work_mode', header: 'Work Mode' },
    { key: 'location', header: 'Location' },
    { key: 'salary_min', header: 'Salary Min' },
    { key: 'salary_max', header: 'Salary Max' },
    { key: 'source', header: 'Source' },
    { key: 'job_url', header: 'Job URL' },
    { key: 'notes', header: 'Notes' },
    { key: 'created_at', header: 'Created At' },
    { key: 'updated_at', header: 'Updated At' },
  ];

  return {
    content: toCsv(columns, rows),
    filename: `jobtrack-applications-${ctx.fileDate}.csv`,
    mimeType: 'text/csv; charset=utf-8',
  };
}

export async function exportApplicationsPdf(db, user, filters = {}) {
  const ctx = resolveUserContext(db, user);
  const rows = fetchFilteredApplications(db, user.id, filters);

  const statusCounts = Object.fromEntries(APP_STATUS_LIST.map((s) => [s, 0]));
  for (const row of rows) {
    if (Object.hasOwn(statusCounts, row.status)) {
      statusCounts[row.status] += 1;
    }
  }

  const filterText = formatFilterSummary([
    ['Status', filters.status],
    ['Company', filters.company],
    ['Search', filters.search],
    ['From', filters.from_date],
    ['To', filters.to_date],
  ]);

  const buffer = await buildPdfBuffer((doc) => {
    renderReportHeader(doc, {
      title: 'Job Applications Report',
      ctx,
      filterText,
    });

    renderKpiCards(doc, [
      { label: 'Matched Apps', value: rows.length },
      { label: 'Applied', value: statusCounts.Applied },
      { label: 'Interviewing', value: statusCounts.Interviewing },
      { label: 'Offers', value: statusCounts.Offer },
      { label: 'Rejected', value: statusCounts.Rejected },
    ]);

    renderSectionHeading(doc, 'Application Records');
    if (rows.length === 0) {
      renderEmptyNotice(doc);
      return;
    }

    renderDataTable(
      doc,
      [
        { key: 'company', header: 'Company', weight: 2.0 },
        { key: 'role_title', header: 'Role Title', weight: 2.4 },
        { key: 'status', header: 'Status', weight: 1.3 },
        { key: 'applied_date', header: 'Applied Date', weight: 1.3 },
        { key: 'work_mode', header: 'Work Mode', weight: 1.1 },
        { key: 'location', header: 'Location', weight: 1.5 },
      ],
      rows
    );
  });

  return {
    buffer,
    filename: `jobtrack-applications-report-${ctx.fileDate}.pdf`,
    mimeType: 'application/pdf',
  };
}

export function exportInterviewsCsv(db, user, filters = {}) {
  const ctx = resolveUserContext(db, user);
  const rows = fetchFilteredInterviews(db, user.id, filters);

  const columns = [
    { key: 'id', header: 'ID' },
    { key: 'company', header: 'Company' },
    { key: 'role_title', header: 'Role Title' },
    { key: 'interview_type', header: 'Interview Type' },
    { key: 'status', header: 'Status' },
    { key: 'scheduled_date', header: 'Scheduled Date' },
    { key: 'scheduled_time', header: 'Scheduled Time' },
    { key: 'duration_minutes', header: 'Duration (Min)' },
    { key: 'interviewer_name', header: 'Interviewer' },
    { key: 'location_or_link', header: 'Location / Link' },
    { key: 'checklist_progress', header: 'Checklist Progress' },
    { key: 'questions', header: 'Questions' },
    { key: 'feedback', header: 'Feedback' },
    { key: 'notes', header: 'Notes' },
  ];

  return {
    content: toCsv(columns, rows),
    filename: `jobtrack-interviews-${ctx.fileDate}.csv`,
    mimeType: 'text/csv; charset=utf-8',
  };
}

export async function exportInterviewsPdf(db, user, filters = {}) {
  const ctx = resolveUserContext(db, user);
  const rows = fetchFilteredInterviews(db, user.id, filters);

  const statusCounts = Object.fromEntries(INTERVIEW_STATUS_LIST.map((s) => [s, 0]));
  for (const row of rows) {
    if (Object.hasOwn(statusCounts, row.status)) {
      statusCounts[row.status] += 1;
    }
  }

  const filterText = formatFilterSummary([
    ['Status', filters.status],
    ['Type', filters.interview_type],
    ['Company', filters.company],
    ['Search', filters.search],
    ['From', filters.from_date],
    ['To', filters.to_date],
  ]);

  const buffer = await buildPdfBuffer((doc) => {
    renderReportHeader(doc, {
      title: 'Interview Schedule & Prep Report',
      ctx,
      filterText,
    });

    renderKpiCards(doc, [
      { label: 'Matched Interviews', value: rows.length },
      { label: 'Upcoming', value: statusCounts.upcoming },
      { label: 'Completed', value: statusCounts.completed },
      { label: 'Missed', value: statusCounts.missed },
      { label: 'Cancelled', value: statusCounts.cancelled },
    ]);

    renderSectionHeading(doc, 'Scheduled Interviews');
    if (rows.length === 0) {
      renderEmptyNotice(doc);
      return;
    }

    renderDataTable(
      doc,
      [
        { key: 'scheduled_date', header: 'Date', weight: 1.2 },
        { key: 'scheduled_time', header: 'Time', weight: 0.8 },
        { key: 'company', header: 'Company', weight: 1.8 },
        { key: 'role_title', header: 'Role Title', weight: 2.0 },
        { key: 'interview_type', header: 'Type', weight: 1.1 },
        { key: 'status', header: 'Status', weight: 1.1 },
        { key: 'interviewer_name', header: 'Interviewer', weight: 1.5 },
        { key: 'checklist_progress', header: 'Prep', weight: 1.5 },
      ],
      rows
    );
  });

  return {
    buffer,
    filename: `jobtrack-interviews-report-${ctx.fileDate}.pdf`,
    mimeType: 'application/pdf',
  };
}

export function exportAnalyticsCsv(db, user, filters = {}) {
  const ctx = resolveUserContext(db, user);
  const months = Number(filters.months ?? 6);
  const summary = getAnalyticsSummary(db, user.id);
  const { distribution, workModes } = getAnalyticsDistribution(db, user.id);
  const { trends } = getAnalyticsTrends(db, user.id, months);

  const rows = [
    { section: 'Summary', category: 'Totals', metric: 'Total Applications', value: summary.totalApplications, extra: '' },
    { section: 'Summary', category: 'Totals', metric: 'Saved', value: summary.savedCount, extra: '' },
    { section: 'Summary', category: 'Totals', metric: 'Active Pipeline', value: summary.activeCount, extra: 'Applied + Interviewing' },
    { section: 'Summary', category: 'Totals', metric: 'Applied', value: summary.appliedCount, extra: '' },
    { section: 'Summary', category: 'Totals', metric: 'Interviewing', value: summary.interviewingCount, extra: '' },
    { section: 'Summary', category: 'Totals', metric: 'Offer', value: summary.offerCount, extra: '' },
    { section: 'Summary', category: 'Totals', metric: 'Rejected', value: summary.rejectedCount, extra: '' },
    { section: 'Summary', category: 'Totals', metric: 'Withdrawn', value: summary.withdrawnCount, extra: '' },
    { section: 'Summary', category: 'Conversion', metric: 'Response Rate (%)', value: summary.responseRate, extra: '%' },
    { section: 'Summary', category: 'Conversion', metric: 'Interview Rate (%)', value: summary.interviewRate, extra: '%' },
    { section: 'Summary', category: 'Conversion', metric: 'Offer Rate (%)', value: summary.offerRate, extra: '%' },
    ...distribution.map((item) => ({
      section: 'Status Distribution',
      category: 'Status',
      metric: item.status,
      value: item.count,
      extra: `${item.percentage}%`,
    })),
    ...workModes.map((item) => ({
      section: 'Work Modes',
      category: 'Work Mode',
      metric: item.work_mode,
      value: item.count,
      extra: '',
    })),
    ...trends.map((item) => ({
      section: 'Monthly Trends',
      category: 'Period',
      metric: item.period,
      value: item.applications,
      extra: `Interviews: ${item.interviews} | Offers: ${item.offers}`,
    })),
  ];

  const columns = [
    { key: 'section', header: 'Section' },
    { key: 'category', header: 'Category' },
    { key: 'metric', header: 'Metric / Period' },
    { key: 'value', header: 'Count / Value' },
    { key: 'extra', header: 'Extra' },
  ];

  return {
    content: toCsv(columns, rows),
    filename: `jobtrack-analytics-${ctx.fileDate}.csv`,
    mimeType: 'text/csv; charset=utf-8',
  };
}

export async function exportAnalyticsPdf(db, user, filters = {}) {
  const ctx = resolveUserContext(db, user);
  const months = Number(filters.months ?? 6);
  const summary = getAnalyticsSummary(db, user.id);
  const { distribution, workModes } = getAnalyticsDistribution(db, user.id);
  const { trends } = getAnalyticsTrends(db, user.id, months);

  const filterText = formatFilterSummary([['Trend Window', `${months} month(s)`]]);

  const buffer = await buildPdfBuffer((doc) => {
    renderReportHeader(doc, {
      title: 'Executive Analytics Report',
      ctx,
      filterText,
    });

    renderKpiCards(doc, [
      { label: 'Total Apps', value: summary.totalApplications },
      { label: 'Active Pipeline', value: summary.activeCount },
      { label: 'Response Rate', value: `${summary.responseRate.toFixed(1)}%` },
      { label: 'Interview Rate', value: `${summary.interviewRate.toFixed(1)}%` },
      { label: 'Offer Rate', value: `${summary.offerRate.toFixed(1)}%` },
    ]);

    if (summary.totalApplications === 0) {
      renderEmptyNotice(
        doc,
        'No application records found yet. Add job applications to populate pipeline analytics.'
      );
      return;
    }

    renderSectionHeading(doc, 'Status Distribution');
    renderDataTable(
      doc,
      [
        { key: 'status', header: 'Status', weight: 2 },
        { key: 'count', header: 'Count', weight: 1 },
        {
          key: 'percentage',
          header: 'Share (%)',
          weight: 1,
          get: (row) => `${Number(row.percentage ?? 0).toFixed(1)}%`,
        },
      ],
      distribution
    );

    renderSectionHeading(doc, 'Work Mode Breakdown');
    renderDataTable(
      doc,
      [
        { key: 'work_mode', header: 'Work Mode', weight: 2 },
        { key: 'count', header: 'Applications', weight: 1 },
      ],
      workModes
    );

    renderSectionHeading(doc, `Monthly Activity Trends (Last ${months} Months)`);
    renderDataTable(
      doc,
      [
        { key: 'period', header: 'Month', weight: 1.5 },
        { key: 'applications', header: 'Applications', weight: 1.2 },
        { key: 'interviews', header: 'Interviews', weight: 1.2 },
        { key: 'offers', header: 'Offers', weight: 1.2 },
      ],
      trends
    );
  });

  return {
    buffer,
    filename: `jobtrack-analytics-report-${ctx.fileDate}.pdf`,
    mimeType: 'application/pdf',
  };
}
