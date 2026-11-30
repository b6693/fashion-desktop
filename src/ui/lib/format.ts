// Display formatting only: UTC from storage → local time, Israeli format dd/MM/yyyy HH:mm.

const pad = (value: number): string => String(value).padStart(2, '0');

export const formatDateTime = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/** Local time only, HH:mm. */
export const formatTime = (iso: string): string => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : `${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/** Local date only, dd/MM/yyyy. */
export const formatLocalDate = (iso: string): string => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
};

/** Minutes → "h:mm", e.g. 85 → "1:25" (BR-22). */
export const formatDuration = (minutes: number): string => `${Math.floor(minutes / 60)}:${pad(minutes % 60)}`;

/** UTC → the value of an <input type="datetime-local"> (local time, "YYYY-MM-DDTHH:mm"). */
export const toLocalInput = (iso: string | null): string => {
  if (iso === null) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** A datetime-local value (local time) → UTC ISO; empty → null; unreadable text is passed on for the use case to reject. */
export const fromLocalInput = (value: string): string | null => {
  if (value.trim() === '') return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toISOString();
};

/** YYYY-MM → MM/yyyy (a monthly charge – D-42). */
export const formatMonth = (isoMonth: string | null): string => {
  if (isoMonth === null) return '';
  const [year, month] = isoMonth.split('-');
  return year && month ? `${month}/${year}` : isoMonth;
};

/** The local calendar month, YYYY-MM. */
export const currentMonth = (now: Date = new Date()): string => `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;

/** YYYY-MM-DD (a calendar date, no time zone) → dd/MM/yyyy. */
export const formatDate = (isoDate: string | null): string => {
  if (isoDate === null) return '';
  const [year, month, day] = isoDate.split('-');
  return year && month && day ? `${day}/${month}/${year}` : isoDate;
};
