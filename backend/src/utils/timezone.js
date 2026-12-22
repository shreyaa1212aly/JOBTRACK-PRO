export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PATTERN = /^(\d{2}):(\d{2})(?::(\d{2}))?$/;

/**
 * Checks whether a value is a valid non-empty IANA timezone identifier.
 *
 * @param {unknown} tz
 * @returns {boolean}
 */
export function isValidTimeZone(tz) {
  if (typeof tz !== 'string') {
    return false;
  }
  const trimmed = tz.trim();
  if (!trimmed) {
    return false;
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

function resolveTimeZone(tz) {
  return isValidTimeZone(tz) ? tz.trim() : DEFAULT_TIMEZONE;
}

function getFormatter(timeZone) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
}

function extractParts(dateObj, timeZone) {
  const parts = getFormatter(timeZone).formatToParts(dateObj);
  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }
  return map;
}

/**
 * Returns the calendar date ('YYYY-MM-DD') in the given IANA timezone.
 *
 * @param {string} [tz]
 * @param {Date} [nowDate]
 * @returns {string}
 */
export function getLocalDateInTimeZone(tz, nowDate = new Date()) {
  const zone = resolveTimeZone(tz);
  const parts = extractParts(nowDate, zone);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/**
 * Returns the local date ('YYYY-MM-DD') and 24-hour time ('HH:MM') in the given IANA timezone.
 *
 * @param {string} [tz]
 * @param {Date} [nowDate]
 * @returns {{ date: string, time: string }}
 */
export function getLocalDateTimeInTimeZone(tz, nowDate = new Date()) {
  const zone = resolveTimeZone(tz);
  const parts = extractParts(nowDate, zone);
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

function parseDateString(dateStr) {
  if (typeof dateStr !== 'string') {
    throw new TypeError('Date string must be a string in YYYY-MM-DD format');
  }
  const match = DATE_PATTERN.exec(dateStr.trim());
  if (!match) {
    throw new RangeError(`Invalid date format "${dateStr}"; expected YYYY-MM-DD`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() + 1 !== month ||
    utc.getUTCDate() !== day
  ) {
    throw new RangeError(`Invalid calendar date "${dateStr}"`);
  }
  return { year, month, day };
}

function parseTimeString(timeStr) {
  if (typeof timeStr !== 'string') {
    throw new TypeError('Time string must be a string in HH:MM format');
  }
  const match = TIME_PATTERN.exec(timeStr.trim());
  if (!match) {
    throw new RangeError(`Invalid time format "${timeStr}"; expected HH:MM`);
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = match[3] ? Number(match[3]) : 0;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) {
    throw new RangeError(`Invalid time value "${timeStr}"`);
  }
  return { hour, minute, second };
}

function getTimeZoneOffsetMs(utcMs, timeZone) {
  const parts = extractParts(new Date(utcMs), timeZone);
  const asUtcMs = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
    0
  );
  return asUtcMs - utcMs;
}

/**
 * Converts a local wall-clock date ('YYYY-MM-DD') and time ('HH:MM') in an IANA timezone
 * into a UTC ISO-8601 timestamp ('YYYY-MM-DDTHH:MM:SS.sssZ') using DST-safe offset resolution.
 *
 * @param {string} dateStr
 * @param {string} [timeStr]
 * @param {string} [tz]
 * @returns {string}
 */
export function zonedDateTimeToUtcIso(dateStr, timeStr = '00:00', tz = DEFAULT_TIMEZONE) {
  const zone = resolveTimeZone(tz);
  const { year, month, day } = parseDateString(dateStr);
  const { hour, minute, second } = parseTimeString(timeStr);

  const wallClockAsUtcMs = Date.UTC(year, month - 1, day, hour, minute, second, 0);
  const offset1 = getTimeZoneOffsetMs(wallClockAsUtcMs, zone);
  let candidateMs = wallClockAsUtcMs - offset1;

  const offset2 = getTimeZoneOffsetMs(candidateMs, zone);
  if (offset2 !== offset1) {
    const candidate2Ms = wallClockAsUtcMs - offset2;
    if (getTimeZoneOffsetMs(candidate2Ms, zone) === offset2) {
      candidateMs = candidate2Ms;
    }
  }

  return new Date(candidateMs).toISOString();
}

/**
 * Pure calendar date arithmetic adding `days` (positive or negative) to a 'YYYY-MM-DD' string.
 *
 * @param {string} dateStr
 * @param {number} days
 * @returns {string}
 */
export function addDaysToDateString(dateStr, days) {
  const { year, month, day } = parseDateString(dateStr);
  const delta = Number.isInteger(days) ? days : Math.trunc(days);
  const target = new Date(Date.UTC(year, month - 1, day + delta));
  const y = String(target.getUTCFullYear()).padStart(4, '0');
  const m = String(target.getUTCMonth() + 1).padStart(2, '0');
  const d = String(target.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
