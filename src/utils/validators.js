function isObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

function isTime(value) {
  return /^\d{2}:\d{2}$/.test(String(value || ''));
}

function validateConfig(config) {
  const issues = [];
  if (!config.app?.app_name) issues.push('app.app_name is required');
  if (!config.app?.database_path) issues.push('app.database_path is required');
  if (!config.channels?.default) issues.push('channels.default is required');
  if (!config.channels?.console?.enabled && config.channels?.default === 'console') issues.push('console channel is default but disabled');
  if (!config.persona?.active_skill) issues.push('persona.active_skill is required');
  if (!isObject(config['fitness.goal']?.nutrition_targets)) issues.push('fitness.goal.nutrition_targets is required');
  if (!Array.isArray(config.schedule?.reminders)) issues.push('schedule.reminders must be an array');
  for (const [index, reminder] of (config.schedule?.reminders || []).entries()) {
    if (!reminder.event_type) issues.push(`schedule.reminders[${index}].event_type is required`);
    if (!isTime(reminder.time)) issues.push(`schedule.reminders[${index}].time must be HH:mm`);
  }
  return issues;
}

module.exports = { validateConfig, isTime };

