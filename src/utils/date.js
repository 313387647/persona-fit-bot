const clock = require('./clock');

function pad(n) { return String(n).padStart(2, '0'); }
function formatDate(d = new Date(), options = {}) { return clock.formatDate(d, options); }
function formatTime(d = new Date(), options = {}) { return clock.formatTime(d, options); }
function formatDateTime(d = new Date(), options = {}) { return clock.formatDateTime(d, options); }
function logicalDate(d = new Date(), options = {}) { return clock.logicalDate(d, options); }
function weekdayName(dateText) { const d = dateText ? new Date(`${dateText}T12:00:00Z`) : new Date(); return ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][d.getUTCDay()]; }
function addDays(dateText, days) { return clock.addDays(dateText, days); }
function localDateTime(dateText, hour, minute = 0) { return `${dateText} ${pad(hour)}:${pad(minute)}:00`; }
function parseTemporalReference(text = '', { now = new Date(), commitmentType = 'workout', config = {} } = {}) {
  const value = String(text);
  const relative = parseRelativeHours(value, now);
  const explicitDate = parseTargetDate(value, now, config);
  let targetDate = relative ? logicalDate(relative, config) : explicitDate || logicalDate(now, config);
  const relativeParts = clock.zonedParts(relative || now, config);
  const requestedClock = relative ? [relativeParts.hour, relativeParts.minute] : parseClock(value);
  const defaults = commitmentType === 'weight' ? [7, 30] : commitmentType === 'record' ? [20, 30] : [18, 30];
  let [hour, minute] = requestedClock || defaults;
  if (requestedClock && !relative && commitmentType === 'workout' && hour >= 6 && hour < 12 && !/凌晨|早上|上午/.test(value)) hour += 12;
  // An unqualified future promise should not be stored with a time that has already passed.
  if (!relative && !explicitDate && !/今天|今晚|今早|今天早上/.test(value)) {
    if (localDateTime(targetDate, hour, minute) <= formatDateTime(now, config)) targetDate = addDays(targetDate, 1);
  }
  return { target_date: targetDate, due_at: localDateTime(targetDate, hour, minute), hour, minute };
}

function parseTargetDate(text = '', now = new Date(), config = {}) {
  const value = String(text);
  const base = logicalDate(now, config);
  const absolute = value.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?/);
  if (absolute) return upcomingMonthDay(base, Number(absolute[1]), Number(absolute[2]));
  if (/下个月第(?:一|1)周/.test(value)) return firstMondayOfNextMonth(base);
  const nextWeek = value.match(/下周([一二三四五六日天])/);
  if (nextWeek) return weekdayInNextWeek(base, weekdayIndex(nextWeek[1]));
  if (/这周末|本周末/.test(value)) return upcomingWeekend(base);
  if (/后天/.test(value)) return addDays(base, 2);
  if (/明天|明早/.test(value)) return addDays(base, 1);
  return null;
}

function parseRelativeHours(text = '', now = new Date()) {
  const match = String(text).match(/(\d+|[一二两三四五六七八九十]{1,3})\s*(?:个)?小时后/);
  if (!match) return null;
  const hours = chineseNumber(match[1]);
  if (!Number.isFinite(hours) || hours < 1 || hours > 72) return null;
  return new Date(now.getTime() + hours * 60 * 60 * 1000);
}

function upcomingMonthDay(baseDate, month, day) {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const base = dateAtNoon(baseDate);
  let year = base.getUTCFullYear();
  let candidate = validDate(year, month, day);
  if (!candidate) return null;
  if (candidate < base) candidate = validDate(year + 1, month, day);
  return candidate ? calendarDate(candidate) : null;
}

function firstMondayOfNextMonth(baseDate) {
  const base = dateAtNoon(baseDate);
  const first = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 1, 12));
  const offset = (8 - first.getUTCDay()) % 7;
  first.setUTCDate(first.getUTCDate() + offset);
  return calendarDate(first);
}

function weekdayInNextWeek(baseDate, index) {
  const monday = mondayOfWeek(baseDate);
  monday.setUTCDate(monday.getUTCDate() + 7 + index);
  return calendarDate(monday);
}

function upcomingWeekend(baseDate) {
  const base = dateAtNoon(baseDate);
  const monday = mondayOfWeek(baseDate);
  const saturday = new Date(monday);
  saturday.setUTCDate(saturday.getUTCDate() + 5);
  if (saturday < base) saturday.setUTCDate(saturday.getUTCDate() + 7);
  return calendarDate(saturday);
}

function mondayOfWeek(dateText) {
  const date = dateAtNoon(dateText);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date;
}

function dateAtNoon(dateText) { return new Date(`${dateText}T12:00:00Z`); }
function validDate(year, month, day) { const date = new Date(Date.UTC(year, month - 1, day, 12)); return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : null; }
function calendarDate(date) { return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`; }
function weekdayIndex(value) { return { 一: 0, 二: 1, 三: 2, 四: 3, 五: 4, 六: 5, 日: 6, 天: 6 }[value]; }
function parseClock(text = '') {
  const numeric = String(text).match(/(?:凌晨|早上|上午|中午|下午|晚上|今晚)?\s*(\d{1,2}|[一二两三四五六七八九十]{1,3})\s*点\s*(半|(?:\d{1,2})分?)?/);
  if (!numeric) return null;
  let hour = chineseNumber(numeric[1]); const marker = numeric[0]; const minute = numeric[2] === '半' ? 30 : numeric[2] ? Number(String(numeric[2]).replace('分', '')) : 0;
  if (/中午/.test(marker) && hour < 11) hour += 12;
  if (/(下午|晚上|今晚)/.test(marker) && hour < 12) hour += 12;
  return [hour, minute];
}
function chineseNumber(value) {
  const text = String(value);
  if (/^\d+$/.test(text)) return Number(text);
  const map = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  if (text === '十') return 10;
  const parts = text.split('十');
  if (parts.length === 2) {
    const tens = parts[0] ? map[parts[0]] : 1;
    const ones = parts[1] ? map[parts[1]] : 0;
    return Number.isFinite(tens) && Number.isFinite(ones) ? tens * 10 + ones : null;
  }
  return map[text] ?? null;
}
module.exports = { formatDate, formatTime, formatDateTime, logicalDate, weekdayName, addDays, localDateTime, parseTemporalReference, parseTargetDate, parseRelativeHours, parseClock, createClock: clock.createClock, clockOptions: clock.clockOptions, logicalDateFromDateTime: clock.logicalDateFromDateTime };
