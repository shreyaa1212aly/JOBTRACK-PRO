export const APPLICATION_STATUSES = [
  'Saved',
  'Applied',
  'Interviewing',
  'Offer',
  'Rejected',
  'Withdrawn',
];

export const WORK_MODES = ['Remote', 'Hybrid', 'Onsite'];

const STATUS_CLASS_MAP = {
  Saved: 'badge-saved',
  Applied: 'badge-applied',
  Interviewing: 'badge-interviewing',
  Offer: 'badge-offer',
  Rejected: 'badge-rejected',
  Withdrawn: 'badge-withdrawn',
};

export function StatusBadge({ status }) {
  const cls = STATUS_CLASS_MAP[status] || 'badge-saved';
  return <span className={`badge ${cls}`}>{status || 'Saved'}</span>;
}
