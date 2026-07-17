const DEFAULT_TIMEZONE = 'Asia/Shanghai';
const DEFAULT_LOGICAL_DAY_START = '06:00';

function clockOptions(config = {}) {
  const app = config.app || config;
  const requestedTimeZone = app.timezone || app.timeZone;
  const requestedLogicalDayStart = app.logical_day_start || app.logicalDayStart;
  const timeZone = validTimezone(requestedTimeZone) ? requestedTimeZone : DEFAULT_TIMEZONE;
  const logicalDayStart = validTime(requestedLogicalDayStart) ? requestedLogicalDayStart : DEFAULT_LOGICAL_DAY_START;
  return { timeZone, logicalDayStart };
}

function createClock(config = {}, { now = () => new Date() } = {}) {
  const options = clockOptions(config);
  return {
    ...options,
    now,
    date: (at = now()) => formatDate(at, options),
    time: (at = now()) => formatTime(at, options),
    dateTime: (at = now()) => formatDateTime(at, options),
    logicalDate: (at = now()) => logicalDate(at, options),
    addMinutes: (minutes, at = now()) => formatDateTime(new Date(at.getTime() + Number(minutes || 0) * 60000), options)
  };
}

function formatDate(at = new Date(), options = {}) {
  const parts = zonedParts(at, options);
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
}

function formatTime(at = new Date(), options = {}) {
  const parts = zonedParts(at, options);
  return `${pad(parts.hour)}:${pad(parts.minute)}`;
}

function formatDateTime(at = new Date(), options = {}) {
  const parts = zonedParts(at, options);
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)} ${pad(parts.hour)}:${pad(parts.minute)}:${pad(parts.second)}`;
}

function logicalDate(at = new Date(), options = {}) {
  const currentDate = formatDate(at, options);
  const minutes = timeToMinutes(formatTime(at, options));
  return minutes < timeToMinutes(clockOptions(options).logicalDayStart) ? addDays(currentDate, -1) : currentDate;
}

function logicalDateFromDateTime(value, options = {}) {
  const match = String(value || '').match(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})/);
  if (!match) return null;
  return timeToMinutes(match[2]) < timeToMinutes(clockOptions(options).logicalDayStart) ? addDays(match[1], -1) : match[1];
}

function zonedParts(at, options = {}) {
  const timeZone = clockOptions(options).timeZone;
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23'
  });
  const values = Object.fromEntries(formatter.formatToParts(at).filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
  return { year: Number(values.year), month: Number(values.month), day: Number(values.day), hour: Number(values.hour), minute: Number(values.minute), second: Number(values.second) };
}

function addDays(dateText, days) {
  const match = String(dateText).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dateText;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + Number(days || 0), 12));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

function timeToMinutes(value) {
  const match = String(value || '').match(/^(\d{1,2}):(\d{2})$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : 0;
}

function validTime(value) {
  const minutes = timeToMinutes(value);
  return /^\d{2}:\d{2}$/.test(String(value || '')) && minutes >= 0 && minutes < 24 * 60;
}

function validTimezone(value) {
  try { new Intl.DateTimeFormat('en-US', { timeZone: value }).format(); return true; }
  catch (_) { return false; }
}

function pad(value) { return String(value).padStart(2, '0'); }

module.exports = { DEFAULT_TIMEZONE, DEFAULT_LOGICAL_DAY_START, clockOptions, createClock, formatDate, formatTime, formatDateTime, logicalDate, logicalDateFromDateTime, zonedParts, addDays, timeToMinutes, validTimezone, validTime };
