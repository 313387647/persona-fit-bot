const { parseRuleMessage } = require('./rule-parser');
const { parseWithLlm } = require('./llm-parser');
const { understanding } = require('./schemas');
const { logicalDate } = require('../utils/date');
const { todayWorkout } = require('../services/workout-service');
const { parseExerciseReport } = require('../services/exercise-report-parser');

async function parseMessage({ text, config }) {
  const rule = parseRuleMessage(text, config);
  if (rule.intent === 'workout_log') return enrichWorkoutReport(rule, text, config);
  return rule.confidence >= 0.8 || rule.write_operation ? rule : parseWithLlm({ text, config, fallback: rule });
}

function enrichWorkoutReport(result, text, config = {}) {
  const training = config['fitness.goal']?.training || {};
  const planned = todayWorkout(config, logicalDate(new Date(), config)).exercises || [];
  const allExercises = Object.values(training.workouts || {}).flat();
  const report = parseExerciseReport(text, { plannedExercises: planned, allExercises });
  return understanding({
    ...result,
    entities: { ...result.entities, exercises: report.exercises, exercise_parse: { recognized: report.recognized, confidence: report.confidence } },
    write_operation: { ...result.write_operation, exercises: report.exercises }
  });
}

module.exports = { parseMessage, enrichWorkoutReport };
