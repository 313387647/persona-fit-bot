const fs = require('fs');
const path = require('path');
const readline = require('readline/promises');
const { stdin, stdout } = require('process');
const { loadConfig, setupConfig, configPath } = require('../utils/config');
const { validateConfig, isTime } = require('../utils/validators');
const { ensureDir, rootPath } = require('../utils/paths');

async function configureInteractive() {
  setupConfig();
  const current = loadConfig();
  const ui = readline.createInterface({ input: stdin, output: stdout });
  try {
    const answers = {};
    answers.display_name = await ask(ui, '称呼', current['user.profile'].display_name);
    answers.timezone = await ask(ui, '时区', current.app.timezone || current['user.profile'].timezone || 'Asia/Shanghai');
    answers.logical_day_start = await askTime(ui, '逻辑日开始时间', current.app.logical_day_start || '06:00');
    answers.height_cm = await askNumber(ui, '身高(cm)', current['user.profile'].height_cm);
    answers.current_weight_kg = await askNumber(ui, '当前体重(kg)', current['fitness.goal'].current_weight_kg);
    answers.target_weight_kg = await askNumber(ui, '目标体重(kg)', current['fitness.goal'].target_weight_kg);
    answers.calories = await askNumber(ui, '每日热量目标(kcal)', current['fitness.goal'].nutrition_targets.calories);
    answers.protein_g = await askNumber(ui, '每日蛋白目标(g)', current['fitness.goal'].nutrition_targets.protein_g);
    answers.feeding_start = await askTime(ui, '进食窗口开始', current['fitness.goal'].feeding_window.start);
    answers.feeding_end = await askTime(ui, '进食窗口结束', current['fitness.goal'].feeding_window.end);
    answers.training_start = await askTime(ui, '默认训练开始时间', current['fitness.goal'].training.default_start_time);
    answers.morning_checkin = await askTime(ui, '早晨提醒时间', reminderTime(current.schedule, 'morning_checkin'));
    answers.training_card = await askTime(ui, '训练卡提醒时间', reminderTime(current.schedule, 'training_card'));
    answers.evening_summary = await askTime(ui, '晚间总结时间', reminderTime(current.schedule, 'evening_summary'));
    answers.daily_nudge_limit = await askNumber(ui, '每日主动提醒上限', current.persona.coaching_policy?.daily_nudge_limit || 4);
    answers.active_skill = await ask(ui, '默认人格 Skill', current.persona.active_skill);
    const updated = buildBasicConfig(current, answers);
    const issues = validateConfig(updated);
    if (issues.length) throw new Error(`配置未通过校验：${issues.join('；')}`);
    const confirmed = await ask(ui, '确认写入配置？输入 yes', 'yes');
    if (!/^y(?:es)?$/i.test(confirmed)) return '已取消，没有修改配置。';
    const backup = writeBasicConfig(updated);
    return `基础配置已更新。备份：${backup}\n下一步运行 npm run doctor。`;
  } finally {
    ui.close();
  }
}

function buildBasicConfig(current, answers) {
  const next = JSON.parse(JSON.stringify(current));
  next.persona.coaching_policy ||= { follow_up_limit_per_day: 2, daily_nudge_limit: 4, prefer_choices: true, allow_playful_nudges: true, strict_after_repeated_miss: false };
  next.app.timezone = validTimezone(answers.timezone) ? answers.timezone : next.app.timezone;
  next.app.logical_day_start = timeOrCurrent(answers.logical_day_start, next.app.logical_day_start || '06:00');
  next['user.profile'].display_name = answers.display_name;
  next['user.profile'].timezone = next.app.timezone;
  next['user.profile'].height_cm = numberOrCurrent(answers.height_cm, next['user.profile'].height_cm);
  next['fitness.goal'].current_weight_kg = numberOrCurrent(answers.current_weight_kg, next['fitness.goal'].current_weight_kg);
  next['fitness.goal'].target_weight_kg = numberOrCurrent(answers.target_weight_kg, next['fitness.goal'].target_weight_kg);
  next['fitness.goal'].nutrition_targets.calories = numberOrCurrent(answers.calories, next['fitness.goal'].nutrition_targets.calories);
  next['fitness.goal'].nutrition_targets.protein_g = numberOrCurrent(answers.protein_g, next['fitness.goal'].nutrition_targets.protein_g);
  next['fitness.goal'].feeding_window.start = timeOrCurrent(answers.feeding_start, next['fitness.goal'].feeding_window.start);
  next['fitness.goal'].feeding_window.end = timeOrCurrent(answers.feeding_end, next['fitness.goal'].feeding_window.end);
  next['fitness.goal'].training.default_start_time = timeOrCurrent(answers.training_start, next['fitness.goal'].training.default_start_time);
  setReminderTime(next.schedule, 'morning_checkin', answers.morning_checkin);
  setReminderTime(next.schedule, 'training_card', answers.training_card);
  setReminderTime(next.schedule, 'evening_summary', answers.evening_summary);
  next.persona.coaching_policy.daily_nudge_limit = numberOrCurrent(answers.daily_nudge_limit, next.persona.coaching_policy.daily_nudge_limit);
  next.persona.active_skill = answers.active_skill || next.persona.active_skill;
  return next;
}

function writeBasicConfig(config) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '');
  const backupDir = rootPath('backups', `config-${stamp}`);
  ensureDir(backupDir);
  for (const name of ['app', 'user.profile', 'fitness.goal', 'schedule', 'persona']) {
    const file = configPath(name);
    fs.copyFileSync(file, path.join(backupDir, path.basename(file)));
    const temporary = `${file}.tmp`;
    fs.writeFileSync(temporary, `${JSON.stringify(config[name], null, 2)}\n`);
    fs.renameSync(temporary, file);
  }
  return backupDir;
}

async function ask(ui, label, current) { const answer = (await ui.question(`${label} [${current ?? ''}]: `)).trim(); return answer || current; }
async function askNumber(ui, label, current) { const value = await ask(ui, label, current); const number = Number(value); if (!Number.isFinite(number) || number <= 0) throw new Error(`${label} 必须是正数。`); return number; }
async function askTime(ui, label, current) { const value = await ask(ui, label, current); if (!isTime(value)) throw new Error(`${label} 必须是 HH:mm。`); return value; }
function reminderTime(schedule, eventType) { return schedule.reminders.find(item => item.event_type === eventType)?.time || ''; }
function setReminderTime(schedule, eventType, time) { const reminder = schedule.reminders.find(item => item.event_type === eventType); if (reminder && isTime(time)) reminder.time = time; }
function numberOrCurrent(value, current) { const number = Number(value); return Number.isFinite(number) && number > 0 ? number : current; }
function timeOrCurrent(value, current) { return isTime(value) ? value : current; }
function validTimezone(value) { try { new Intl.DateTimeFormat('en-US', { timeZone: value }).format(); return true; } catch (_) { return false; } }

module.exports = { configureInteractive, buildBasicConfig, writeBasicConfig, validTimezone };
