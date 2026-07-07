function pad(n) { return String(n).padStart(2, '0'); }
function formatDate(d = new Date()) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function formatTime(d = new Date()) { return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
function formatDateTime(d = new Date()) { return `${formatDate(d)} ${formatTime(d)}:${pad(d.getSeconds())}`; }
function logicalDate(d = new Date()) { const x = new Date(d); if (x.getHours() < 6) x.setDate(x.getDate() - 1); return formatDate(x); }
function weekdayName(dateText) { const d = dateText ? new Date(`${dateText}T12:00:00`) : new Date(); return ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][d.getDay()]; }
module.exports = { formatDate, formatTime, formatDateTime, logicalDate, weekdayName };

