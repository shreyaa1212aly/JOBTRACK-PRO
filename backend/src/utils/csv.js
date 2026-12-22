const FORMULA_PREFIX_RE = /^[\t\r ]*[=+\-@\t\r]/;
const NEEDS_QUOTING_RE = /[,"\r\n']/;

/**
 * Converts a value to a spreadsheet-safe string, neutralizing formula injection
 * (`=`, `+`, `-`, `@`, `\t`, `\r`, even after leading whitespace).
 *
 * @param {unknown} value
 * @returns {string}
 */
export function sanitizeCsvCell(value) {
  if (value === null || value === undefined) {
    return '';
  }

  let str;
  if (value instanceof Date) {
    str = Number.isNaN(value.getTime()) ? '' : value.toISOString();
  } else if (typeof value === 'object') {
    str = JSON.stringify(value) ?? '';
  } else {
    str = String(value);
  }

  if (FORMULA_PREFIX_RE.test(str)) {
    return `'${str}`;
  }

  return str;
}

/**
 * Sanitizes a cell value and applies RFC 4180 CSV double-quote escaping.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function escapeCsvField(value) {
  const sanitized = sanitizeCsvCell(value);
  if (NEEDS_QUOTING_RE.test(sanitized)) {
    return `"${sanitized.replace(/"/g, '""')}"`;
  }
  return sanitized;
}

/**
 * Serializes columns and rows into an RFC 4180 UTF-8 CSV string with CRLF line endings
 * and formula-injection protection. Always emits the header row even when `rows` is empty.
 *
 * @param {Array<string | { key: string, header?: string, get?: (row: any) => unknown }>} columns
 * @param {Array<Record<string, unknown> | unknown[]>} [rows]
 * @returns {string}
 */
export function toCsv(columns, rows = []) {
  if (!Array.isArray(columns) || columns.length === 0) {
    return '';
  }

  const normalizedCols = columns.map((col, index) => {
    if (typeof col === 'string') {
      return { key: col, header: col, index, get: null };
    }
    const key = String(col.key ?? '');
    const header = String(col.header ?? key);
    const get = typeof col.get === 'function' ? col.get : null;
    return { key, header, index, get };
  });

  const lines = [
    normalizedCols.map((col) => escapeCsvField(col.header)).join(','),
  ];

  for (const row of rows) {
    const line = normalizedCols
      .map((col) => {
        if (Array.isArray(row)) {
          return escapeCsvField(row[col.index]);
        }
        const raw = col.get ? col.get(row) : row?.[col.key];
        return escapeCsvField(raw);
      })
      .join(',');
    lines.push(line);
  }

  return `${lines.join('\r\n')}\r\n`;
}
