function evaluateSafety(state) { const checkin = state.readiness.checkin || {}; const highRpe = (state.readiness.recent_rpe || []).filter(x => x >= 9).length >= 2; return { pain: Number(checkin.pain || 0) >= 4, high_rpe: highRpe, no_progression: Number(checkin.pain || 0) >= 4 || highRpe }; }
module.exports = { evaluateSafety };
