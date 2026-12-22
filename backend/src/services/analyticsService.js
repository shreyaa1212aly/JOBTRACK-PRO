const VALID_STATUSES = [
  'Saved',
  'Applied',
  'Interviewing',
  'Offer',
  'Rejected',
  'Withdrawn',
];

const VALID_WORK_MODES = ['Remote', 'Hybrid', 'Onsite'];

function toRate(numerator, denominator) {
  if (!denominator || denominator <= 0) {
    return 0;
  }
  return Number(((numerator / denominator) * 100).toFixed(1));
}

function buildMonthWindow(months) {
  const now = new Date();
  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth();
  const periods = [];

  for (let offset = months - 1; offset >= 0; offset -= 1) {
    const d = new Date(Date.UTC(currentYear, currentMonth - offset, 1));
    const year = d.getUTCFullYear();
    const month = String(d.getUTCMonth() + 1).padStart(2, '0');
    periods.push(`${year}-${month}`);
  }

  return periods;
}

/**
 * Computes real-time application metrics and funnel conversion rates
 * strictly scoped to the authenticated user.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {number} userId
 */
export function getAnalyticsSummary(db, userId) {
  const row = db
    .prepare(
      `
      SELECT
        COUNT(*) AS total_applications,
        COALESCE(SUM(CASE WHEN ja.status = 'Saved' THEN 1 ELSE 0 END), 0) AS saved_count,
        COALESCE(SUM(CASE WHEN ja.status = 'Applied' THEN 1 ELSE 0 END), 0) AS applied_count,
        COALESCE(SUM(CASE WHEN ja.status = 'Interviewing' THEN 1 ELSE 0 END), 0) AS interviewing_count,
        COALESCE(SUM(CASE WHEN ja.status = 'Offer' THEN 1 ELSE 0 END), 0) AS offer_count,
        COALESCE(SUM(CASE WHEN ja.status = 'Rejected' THEN 1 ELSE 0 END), 0) AS rejected_count,
        COALESCE(SUM(CASE WHEN ja.status = 'Withdrawn' THEN 1 ELSE 0 END), 0) AS withdrawn_count,
        COALESCE(SUM(CASE WHEN ja.status IN ('Interviewing', 'Offer', 'Rejected') OR EXISTS (
          SELECT 1
          FROM status_history sh
          WHERE sh.application_id = ja.id
            AND sh.user_id = ja.user_id
            AND sh.to_status IN ('Interviewing', 'Offer', 'Rejected')
        ) THEN 1 ELSE 0 END), 0) AS responded_count,
        COALESCE(SUM(CASE WHEN ja.status IN ('Interviewing', 'Offer') OR EXISTS (
          SELECT 1
          FROM status_history sh
          WHERE sh.application_id = ja.id
            AND sh.user_id = ja.user_id
            AND sh.to_status IN ('Interviewing', 'Offer')
        ) THEN 1 ELSE 0 END), 0) AS interview_reached_count
      FROM job_applications ja
      WHERE ja.user_id = ?
      `
    )
    .get(userId);

  const totalApplications = Number(row?.total_applications ?? 0);
  const savedCount = Number(row?.saved_count ?? 0);
  const appliedCount = Number(row?.applied_count ?? 0);
  const interviewingCount = Number(row?.interviewing_count ?? 0);
  const offerCount = Number(row?.offer_count ?? 0);
  const rejectedCount = Number(row?.rejected_count ?? 0);
  const withdrawnCount = Number(row?.withdrawn_count ?? 0);
  const respondedCount = Number(row?.responded_count ?? 0);
  const interviewOrOfferReachedCount = Number(row?.interview_reached_count ?? 0);

  const activeCount = appliedCount + interviewingCount;
  const submittedCount = totalApplications - savedCount;

  return {
    totalApplications,
    savedCount,
    activeCount,
    appliedCount,
    interviewingCount,
    offerCount,
    rejectedCount,
    withdrawnCount,
    responseRate: toRate(respondedCount, submittedCount),
    interviewRate: toRate(interviewOrOfferReachedCount, submittedCount),
    offerRate: toRate(offerCount, submittedCount),
  };
}

/**
 * Computes status distribution (with percentages) and work mode counts
 * strictly scoped to the authenticated user.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {number} userId
 */
export function getAnalyticsDistribution(db, userId) {
  const statusRows = db
    .prepare(
      `
      SELECT status, COUNT(*) AS count
      FROM job_applications
      WHERE user_id = ?
      GROUP BY status
      `
    )
    .all(userId);

  const workModeRows = db
    .prepare(
      `
      SELECT work_mode, COUNT(*) AS count
      FROM job_applications
      WHERE user_id = ?
      GROUP BY work_mode
      `
    )
    .all(userId);

  const statusCountMap = new Map();
  let total = 0;
  for (const row of statusRows) {
    const count = Number(row.count ?? 0);
    statusCountMap.set(row.status, count);
    total += count;
  }

  const workModeCountMap = new Map();
  for (const row of workModeRows) {
    workModeCountMap.set(row.work_mode, Number(row.count ?? 0));
  }

  const distribution = VALID_STATUSES.map((status) => {
    const count = statusCountMap.get(status) ?? 0;
    return {
      status,
      count,
      percentage: toRate(count, total),
    };
  });

  const workModes = VALID_WORK_MODES.map((workMode) => ({
    work_mode: workMode,
    count: workModeCountMap.get(workMode) ?? 0,
  }));

  return {
    distribution,
    workModes,
  };
}

/**
 * Computes monthly application/interview/offer trends over the requested
 * lookback window and returns the 10 most recent status transitions.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {number} userId
 * @param {number} [months=6]
 */
export function getAnalyticsTrends(db, userId, months = 6) {
  const periods = buildMonthWindow(months);
  const startPeriod = periods[0];
  const endPeriod = periods[periods.length - 1];

  const appRows = db
    .prepare(
      `
      SELECT
        substr(COALESCE(applied_date, substr(created_at, 1, 10)), 1, 7) AS period,
        COUNT(*) AS count
      FROM job_applications
      WHERE user_id = ?
        AND substr(COALESCE(applied_date, substr(created_at, 1, 10)), 1, 7) >= ?
        AND substr(COALESCE(applied_date, substr(created_at, 1, 10)), 1, 7) <= ?
      GROUP BY period
      `
    )
    .all(userId, startPeriod, endPeriod);

  const transitionRows = db
    .prepare(
      `
      SELECT
        substr(changed_at, 1, 7) AS period,
        COALESCE(SUM(CASE WHEN to_status = 'Interviewing' THEN 1 ELSE 0 END), 0) AS interviews,
        COALESCE(SUM(CASE WHEN to_status = 'Offer' THEN 1 ELSE 0 END), 0) AS offers
      FROM status_history
      WHERE user_id = ?
        AND to_status IN ('Interviewing', 'Offer')
        AND substr(changed_at, 1, 7) >= ?
        AND substr(changed_at, 1, 7) <= ?
      GROUP BY period
      `
    )
    .all(userId, startPeriod, endPeriod);

  const bucketMap = new Map(
    periods.map((period) => [
      period,
      {
        period,
        applications: 0,
        interviews: 0,
        offers: 0,
      },
    ])
  );

  for (const row of appRows) {
    const bucket = bucketMap.get(row.period);
    if (bucket) {
      bucket.applications = Number(row.count ?? 0);
    }
  }

  for (const row of transitionRows) {
    const bucket = bucketMap.get(row.period);
    if (bucket) {
      bucket.interviews = Number(row.interviews ?? 0);
      bucket.offers = Number(row.offers ?? 0);
    }
  }

  const activityRows = db
    .prepare(
      `
      SELECT
        sh.id,
        sh.application_id,
        ja.company,
        ja.role_title,
        sh.from_status,
        sh.to_status,
        sh.note,
        sh.changed_at
      FROM status_history sh
      INNER JOIN job_applications ja
        ON ja.id = sh.application_id AND ja.user_id = sh.user_id
      WHERE sh.user_id = ?
      ORDER BY sh.changed_at DESC, sh.id DESC
      LIMIT 10
      `
    )
    .all(userId);

  const recentActivity = activityRows.map((row) => ({
    id: Number(row.id),
    application_id: Number(row.application_id),
    company: String(row.company),
    role_title: String(row.role_title),
    from_status: row.from_status ?? null,
    to_status: String(row.to_status),
    note: String(row.note ?? ''),
    changed_at: String(row.changed_at),
  }));

  return {
    trends: Array.from(bucketMap.values()),
    recentActivity,
  };
}
