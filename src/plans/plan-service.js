const workouts = require('../services/workout-service');
function fullPlan(config, date) { return workouts.todayWorkout(config, date); }
function shortPlan(config, date, minutes = 20) { const full = fullPlan(config, date); const exercises = (full.exercises || []).slice(0, minutes <= 20 ? 3 : 4).map(exercise => ({ ...exercise, target: reduceSets(exercise.target) })); return { ...full, exercises, minutes, mode: 'short' }; }
function reduceSets(target = '') { return String(target).replace(/x\s*3\b/gi, 'x 2').replace(/×\s*3\b/g, '× 2'); }
module.exports = { fullPlan, shortPlan };
