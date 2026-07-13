function pad(n) { return String(n).padStart(2, '0'); }
function formatDate(d = new Date()) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function formatTime(d = new Date()) { return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
function formatDateTime(d = new Date()) { return `${formatDate(d)} ${formatTime(d)}:${pad(d.getSeconds())}`; }
function logicalDate(d = new Date()) { const x = new Date(d); if (x.getHours() < 6) x.setDate(x.getDate() - 1); return formatDate(x); }
function weekdayName(dateText) { const d = dateText ? new Date(`${dateText}T12:00:00`) : new Date(); return ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][d.getDay()]; }
function addDays(dateText, days) { const date = new Date(`${dateText}T12:00:00`); date.setDate(date.getDate() + days); return formatDate(date); }
function localDateTime(dateText, hour, minute = 0) { return `${dateText} ${pad(hour)}:${pad(minute)}:00`; }
function parseTemporalReference(text = '', { now = new Date(), commitmentType = 'workout' } = {}) {
  const value = String(text);
  let targetDate = logicalDate(now);
  if (/后天/.test(value)) targetDate = addDays(targetDate, 2);
  else if (/明天|明早/.test(value)) targetDate = addDays(targetDate, 1);
  const clock = parseClock(value);
  const defaults = commitmentType === 'weight' ? [7, 30] : commitmentType === 'record' ? [20, 30] : [18, 30];
  let [hour, minute] = clock || defaults;
  if (clock && commitmentType === 'workout' && hour >= 6 && hour < 12 && !/凌晨|早上|上午/.test(value)) hour += 12;
  return { target_date: targetDate, due_at: localDateTime(targetDate, hour, minute), hour, minute };
}
function parseClock(text = '') {
  const numeric = String(text).match(/(?:凌晨|早上|上午|中午|下午|晚上|今晚)?\s*(\d{1,2}|[一二三四五六七八九十两])\s*点\s*(半|(?:\d{1,2})分?)?/);
  if (!numeric) return null;
  let hour = chineseNumber(numeric[1]); const marker = numeric[0]; const minute = numeric[2] === '半' ? 30 : numeric[2] ? Number(String(numeric[2]).replace('分', '')) : 0;
  if (/(下午|晚上|今晚)/.test(marker) && hour < 12) hour += 12;
  return [hour, minute];
}
function chineseNumber(value) { const map = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }; return /^\d+$/.test(String(value)) ? Number(value) : map[value]; }
module.exports = { formatDate, formatTime, formatDateTime, logicalDate, weekdayName, addDays, localDateTime, parseTemporalReference };
