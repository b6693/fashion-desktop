// Display formatting only: UTC from storage → local time, Israeli format dd/MM/yyyy HH:mm.

const pad = (value: number): string => String(value).padStart(2, '0');

export const formatDateTime = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/** YYYY-MM-DD (a calendar date, no time zone) → dd/MM/yyyy. */
export const formatDate = (isoDate: string | null): string => {
  if (isoDate === null) return '';
  const [year, month, day] = isoDate.split('-');
  return year && month && day ? `${day}/${month}/${year}` : isoDate;
};
