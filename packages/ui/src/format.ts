import type { ApiError } from '@darkspace/core';

const dayAndTime = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
const dayOnly = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const relative = new Intl.RelativeTimeFormat('en-US', { numeric: 'always', style: 'short' });
const decimals = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

export const formatDayAndTime = (time: number) => dayAndTime.format(time);
export const formatDay = (time: number) => dayOnly.format(time);
export const formatNumber = (value: number) => decimals.format(value);

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "in 3 hr." or "2 days ago". Rounds towards now, so a deadline never looks further off than it is. */
export function formatRelative(time: number, now: number): string {
  const difference = time - now;
  const size = Math.abs(difference);
  if (size < MINUTE) return difference < 0 ? 'just now' : 'in under a minute';
  if (size < HOUR) return relative.format(Math.trunc(difference / MINUTE), 'minute');
  if (size < 2 * DAY) return relative.format(Math.trunc(difference / HOUR), 'hour');
  return relative.format(Math.trunc(difference / DAY), 'day');
}

/** For something that already happened, even if the page's clock lags a few seconds behind. */
export const formatAgo = (time: number, now: number) => formatRelative(time, Math.max(now, time + 1));

/** "2d 4h left". Rounds down, so it never promises more time than there is. */
export function formatTimeLeft(time: number, now: number): string {
  const left = Math.max(0, time - now);
  const [days, hours, minutes] = [Math.floor(left / DAY), Math.floor((left % DAY) / HOUR), Math.floor((left % HOUR) / MINUTE)];
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${minutes}m left`;
  return minutes > 0 ? `${minutes}m left` : 'under 1m left';
}

export function formatScore(got: number | null, max: number | null): string {
  if (got === null && max === null) return '';
  return `${got === null ? '–' : formatNumber(got)} / ${max === null ? '–' : formatNumber(max)}`;
}

/** "45 / 50" -> "90%". Null for anything that isn't a plain score, such as "A" or "90 %". */
export function percentOf(grade: string): string | null {
  const match = /^([\d.,]+)\s*\/\s*([\d.,]+)$/.exec(grade.trim());
  if (!match) return null;
  const [got, max] = [match[1], match[2]].map((part) => Number(part!.replaceAll(',', '')));
  const percent = (got! / max!) * 100;
  return Number.isFinite(percent) ? `${formatNumber(percent)}%` : null;
}

/** One decimal, rounded up: scoring what it says must always be enough. */
export const formatNeeded = (value: number) => formatNumber(Math.ceil(value * 10 - 1e-6) / 10);

/** Reads "85", "85%" or "42.5/50" (as 85). Null for anything else. */
export function parseAmount(text: string): number | null {
  const match = /^(\d+\.?\d*|\.\d+)\s*(?:%|\/\s*(\d+\.?\d*|\.\d+))?$/.exec(text.trim());
  if (!match) return null;
  const amount = match[2] === undefined ? Number(match[1]) : (Number(match[1]) / Number(match[2])) * 100;
  return Number.isFinite(amount) ? amount : null;
}

/** Why Gradescope's part of a page is missing, as a sentence. */
export function explainGradescope(error: ApiError): string {
  switch (error.kind) {
    case 'signed-out':
      return "You're signed out of Gradescope.";
    case 'forbidden':
    case 'not-found':
      return "Gradescope doesn't let you open this.";
    case 'offline':
      return "Couldn't reach Gradescope. Check your connection.";
    case 'server':
      return "Gradescope didn't answer properly. Try refreshing.";
    case 'bad-response':
      return "Couldn't read this Gradescope page. Its layout may have changed.";
  }
}

/** Why a request failed, as a sentence. `what` completes it, e.g. "grades". */
export function explain(error: ApiError, what: string): string {
  switch (error.kind) {
    case 'signed-out':
      return `Log in to load ${what}.`;
    case 'forbidden':
      return `Brightspace doesn't share ${what} here.`;
    case 'not-found':
      return `Brightspace has no ${what} here.`;
    case 'offline':
      return `Couldn't load ${what}. Check your connection.`;
    case 'server':
      return `Couldn't load ${what}. Try refreshing.`;
    case 'bad-response':
      return `Couldn't read ${what} from Brightspace.`;
  }
}
