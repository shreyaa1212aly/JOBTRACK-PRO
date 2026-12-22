import { INTERVIEW_STATUS_LABELS, INTERVIEW_TYPE_LABELS } from './InterviewForm.jsx';
import { EmptyState } from '../common/EmptyState.jsx';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function parseIsoDate(iso) {
  if (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  }
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function formatIsoDate(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysUtc(date, days) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days));
}

function addMonthsUtc(date, months) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
}

function getMonthGridDays(anchorIso) {
  const anchor = parseIsoDate(anchorIso);
  const year = anchor.getUTCFullYear();
  const month = anchor.getUTCMonth();
  const firstOfMonth = new Date(Date.UTC(year, month, 1));
  const startDayOfWeek = firstOfMonth.getUTCDay();
  const gridStart = addDaysUtc(firstOfMonth, -startDayOfWeek);

  const days = [];
  for (let i = 0; i < 42; i += 1) {
    const cellDate = addDaysUtc(gridStart, i);
    days.push({
      iso: formatIsoDate(cellDate),
      dayNumber: cellDate.getUTCDate(),
      isCurrentMonth: cellDate.getUTCMonth() === month,
    });
  }
  return days;
}

function getWeekGridDays(anchorIso) {
  const anchor = parseIsoDate(anchorIso);
  const startOfWeek = addDaysUtc(anchor, -anchor.getUTCDay());
  const days = [];
  for (let i = 0; i < 7; i += 1) {
    const cellDate = addDaysUtc(startOfWeek, i);
    days.push({
      iso: formatIsoDate(cellDate),
      weekday: WEEKDAYS[cellDate.getUTCDay()],
      dayNumber: cellDate.getUTCDate(),
      monthShort: MONTH_NAMES[cellDate.getUTCMonth()].slice(0, 3),
    });
  }
  return days;
}

function formatPeriodHeading(view, anchorIso) {
  const anchor = parseIsoDate(anchorIso);
  if (view === 'week') {
    const week = getWeekGridDays(anchorIso);
    const first = week[0];
    const last = week[6];
    const year = parseIsoDate(last.iso).getUTCFullYear();
    return `${first.monthShort} ${first.dayNumber} – ${last.monthShort} ${last.dayNumber}, ${year}`;
  }
  if (view === 'agenda') {
    return 'Chronological Schedule';
  }
  return `${MONTH_NAMES[anchor.getUTCMonth()]} ${anchor.getUTCFullYear()}`;
}

export function InterviewCalendar({
  interviews = [],
  view = 'month',
  anchorDate,
  onViewChange,
  onAnchorDateChange,
  onSelectInterview,
}) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const activeAnchor = anchorDate || todayIso;

  const groupedByDate = interviews.reduce((acc, item) => {
    const key = item.scheduled_date;
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  }, {});

  const handlePrev = () => {
    const base = parseIsoDate(activeAnchor);
    if (view === 'week') {
      onAnchorDateChange?.(formatIsoDate(addDaysUtc(base, -7)));
    } else {
      onAnchorDateChange?.(formatIsoDate(addMonthsUtc(base, -1)));
    }
  };

  const handleNext = () => {
    const base = parseIsoDate(activeAnchor);
    if (view === 'week') {
      onAnchorDateChange?.(formatIsoDate(addDaysUtc(base, 7)));
    } else {
      onAnchorDateChange?.(formatIsoDate(addMonthsUtc(base, 1)));
    }
  };

  const handleToday = () => {
    onAnchorDateChange?.(todayIso);
  };

  const monthDays = view === 'month' ? getMonthGridDays(activeAnchor) : [];
  const weekDays = view === 'week' ? getWeekGridDays(activeAnchor) : [];
  const sortedAgenda = [...interviews].sort((a, b) => {
    const dateCmp = String(a.scheduled_date).localeCompare(String(b.scheduled_date));
    if (dateCmp !== 0) return dateCmp;
    return String(a.scheduled_time).localeCompare(String(b.scheduled_time));
  });

  return (
    <div className="card">
      <div className="calendar-toolbar">
        <div className="flex items-center gap-2 flex-wrap">
          {view !== 'agenda' ? (
            <>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handlePrev}
                aria-label={view === 'week' ? 'Previous week' : 'Previous month'}
              >
                ← Prev
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleToday}>
                Today
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleNext}
                aria-label={view === 'week' ? 'Next week' : 'Next month'}
              >
                Next →
              </button>
            </>
          ) : null}
          <h2 className="card-title" style={{ marginLeft: view !== 'agenda' ? 'var(--space-2)' : 0 }}>
            {formatPeriodHeading(view, activeAnchor)}
          </h2>
        </div>

        <div className="calendar-view-tabs" role="tablist" aria-label="Calendar view">
          {['month', 'week', 'agenda'].map((mode) => (
            <button
              key={mode}
              type="button"
              role="tab"
              aria-selected={view === mode}
              className={`calendar-view-tab ${view === mode ? 'active' : ''}`}
              onClick={() => onViewChange?.(mode)}
            >
              {mode.charAt(0).toUpperCase() + mode.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {view === 'month' ? (
        <div role="region" aria-label="Monthly interview calendar">
          <div className="calendar-weekday-row">
            {WEEKDAYS.map((day) => (
              <div key={day} className="calendar-weekday-cell">
                {day}
              </div>
            ))}
          </div>

          <div className="calendar-month-grid">
            {monthDays.map((day) => {
              const dayInterviews = groupedByDate[day.iso] || [];
              const cellClasses = [
                'calendar-day-cell',
                !day.isCurrentMonth ? 'calendar-day-outside' : '',
                day.iso === todayIso ? 'calendar-day-today' : '',
              ]
                .filter(Boolean)
                .join(' ');

              return (
                <div key={day.iso} className={cellClasses} data-date={day.iso}>
                  <span className="calendar-day-number">{day.dayNumber}</span>
                  {dayInterviews.map((interview) => (
                    <button
                      key={interview.id}
                      type="button"
                      className={`calendar-event-chip badge-${interview.status}`}
                      onClick={() => onSelectInterview?.(interview)}
                      title={`${interview.scheduled_time} — ${interview.company} (${interview.role_title}) [${INTERVIEW_STATUS_LABELS[interview.status] || interview.status}]`}
                    >
                      <span className="mono">{interview.scheduled_time}</span>
                      <span className="truncate">{interview.company}</span>
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {view === 'week' ? (
        <div className="calendar-week-grid" role="region" aria-label="Weekly interview calendar">
          {weekDays.map((day) => {
            const dayInterviews = groupedByDate[day.iso] || [];
            const cellClasses = [
              'calendar-day-cell',
              day.iso === todayIso ? 'calendar-day-today' : '',
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <div key={day.iso} className={cellClasses} data-date={day.iso}>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-secondary">
                    {day.weekday} {day.monthShort}
                  </span>
                  <span className="calendar-day-number">{day.dayNumber}</span>
                </div>

                {dayInterviews.length === 0 ? (
                  <p className="text-xs text-muted">No interviews</p>
                ) : (
                  dayInterviews.map((interview) => (
                    <button
                      key={interview.id}
                      type="button"
                      className={`calendar-event-chip badge-${interview.status}`}
                      onClick={() => onSelectInterview?.(interview)}
                    >
                      <span className="mono">{interview.scheduled_time}</span>
                      <span className="truncate">
                        {interview.company} · {INTERVIEW_TYPE_LABELS[interview.interview_type] || interview.interview_type}
                      </span>
                    </button>
                  ))
                )}
              </div>
            );
          })}
        </div>
      ) : null}

      {view === 'agenda' ? (
        sortedAgenda.length === 0 ? (
          <EmptyState
            title="No interviews match these filters"
            description="Schedule a new interview or clear active search and status filters."
          />
        ) : (
          <div className="calendar-agenda-list" role="region" aria-label="Interview agenda list">
            {sortedAgenda.map((interview) => {
              const checklist = Array.isArray(interview.prep_checklist)
                ? interview.prep_checklist
                : [];
              const doneCount = checklist.filter((c) => c.done).length;

              return (
                <article key={interview.id} className="calendar-agenda-item">
                  <div className="flex items-center gap-4 flex-wrap">
                    <div className="upcoming-interview-date">
                      <span>{interview.scheduled_date}</span>
                      <span>{interview.scheduled_time}</span>
                    </div>

                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-primary">
                          {interview.company} — {interview.role_title}
                        </span>
                        <span className={`badge badge-${interview.status}`}>
                          {INTERVIEW_STATUS_LABELS[interview.status] || interview.status}
                        </span>
                        <span className="badge badge-saved">
                          {INTERVIEW_TYPE_LABELS[interview.interview_type] || interview.interview_type}
                        </span>
                      </div>

                      <div className="text-xs text-secondary mt-1">
                        {interview.duration_minutes} min
                        {interview.interviewer_name ? ` · Interviewer: ${interview.interviewer_name}` : ''}
                        {checklist.length > 0 ? ` · Prep: ${doneCount}/${checklist.length}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onSelectInterview?.(interview)}
                    >
                      Prep &amp; Details
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : null}
    </div>
  );
}
