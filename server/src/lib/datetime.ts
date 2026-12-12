/** Convert a JS Date / ISO string / MySQL datetime to a UTC 'YYYY-MM-DD HH:mm:ss' value. */
export function toMysqlUtc(input: unknown): string {
  if (input === null || input === undefined || input === '') return currentMysqlUtc();
  const date = input instanceof Date ? input : new Date(String(input));
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid date/time: ${String(input)}`);
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

export function currentMysqlUtc(): string {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

/** UTC date only (YYYY-MM-DD). */
export function toDateOnly(input: unknown): string | null {
  if (input === null || input === undefined || input === '') return null;
  const s = String(input);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const date = new Date(s);
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid date: ${s}`);
  return date.toISOString().slice(0, 10);
}

export function currentDateOnly(): string {
  return new Date().toISOString().slice(0, 10);
}
