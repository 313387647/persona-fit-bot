const { shortPlan } = require('../plans/plan-service');
const { findMemory } = require('../memory/coaching-memory-service');

function decide({ understanding, state, config }) {
  const safety = state.safety;
  const checkin = state.readiness.checkin || state.readiness || {};
  const interruption = state.interruption_days_before_action ?? state.interruption_days;
  const base = { goal: '保持可持续执行', reason: '', options: [], must_include: [], must_avoid: [], follow_up: null };
  if (safety.pain) return { ...base, move: 'recommend_recovery', reason: '用户报告疼痛，先保护恢复，不增加训练量。', options: ['今天休息或轻松步行', '记录疼痛位置与程度'], must_avoid: ['加重量', '高强度训练'], follow_up: { type: 'checkin', after_hours: 24 } };
  if (safety.high_rpe) return { ...base, move: 'recommend_recovery', reason: '连续两次 RPE 很高，下一次先恢复，不增加训练量。', options: ['恢复日', '轻松步行和睡眠优先'], must_avoid: ['加重量', '加组数'], follow_up: { type: 'checkin', after_hours: 24 } };
  if (Number(checkin.soreness || 0) >= 6) return { ...base, move: 'recommend_recovery', reason: '酸痛明显，今天不拿恢复去赌训练质量。', options: ['步行和轻拉伸', '明天再评估'], must_avoid: ['腿部高强度训练'], follow_up: { type: 'checkin', after_hours: 24 } };
  if (Number(checkin.sleep_hours || 24) < 6 || Number(checkin.energy || 5) <= 2 || understanding.intent === 'user_fatigued') return { ...base, move: 'recommend_recovery', reason: '恢复能力偏低，今天不安排完整训练。', options: ['20 分钟短版', '步行和拉伸'], must_avoid: ['硬顶完整训练'], follow_up: { type: 'checkin', after_hours: 12 } };
  if (understanding.memory_observations?.length && understanding.intent === 'chat') return { ...base, move: 'acknowledge_and_continue', reason: '已保存会改变后续决策的偏好。', options: [], follow_up: null };
  if (understanding.intent === 'short_workout_request') return { ...base, move: 'offer_short_workout', reason: usesOvertimeShort(state, understanding) ? '你之前说加班时短版更容易坚持，今天按这个偏好来。' : '可用时间有限，保留高优先级动作更容易持续。', options: [shortPlan(config, state.date, understanding.entities.available_minutes)], follow_up: { type: 'workout_check', after_hours: 3 } };
  if (understanding.intent === 'user_lazy') return { ...base, move: 'offer_short_workout', reason: usesOvertimeShort(state, understanding) ? '你之前说加班时短版更容易坚持，今天按这个偏好来。' : '今天不想练也可以降级，不需要硬撑完整计划。', options: [shortPlan(config, state.date, 20)], follow_up: { type: 'workout_check', after_hours: 3 } };
  if (understanding.intent === 'user_anxious') return { ...base, move: 'ask_for_missing_context', reason: '先把焦虑缩小为一件可处理的小事。', options: ['告诉我现在最担心的是体重、饮食还是训练'], follow_up: null };
  if (understanding.intent === 'exercise_question') return { ...base, move: 'ask_for_missing_context', reason: '这是动作技术问题，先确认动作和当前不适部位。', options: ['说一下是动作轨迹、发力还是疼痛'], follow_up: null };
  if (understanding.intent === 'reschedule_request') return { ...base, move: 'offer_reschedule', reason: '改期会改变本周安排，需要先确认。', options: ['确认后顺延一次，不补做两份训练'], must_include: ['需要确认'], follow_up: null };
  if (understanding.intent === 'ask_plan') return { ...base, move: 'offer_full_workout', reason: '今天有既定计划。', options: [state.today_plan], must_include: state.training_progress?.primary ? ['基于上次训练数据给出一条保守建议'] : [], must_avoid: ['擅自修改长期计划', '高 RPE 时建议加重量'], follow_up: { type: 'workout_check', after_hours: 3 } };
  if (understanding.intent === 'daily_checkin' && Number.isFinite(checkin.energy) && checkin.energy <= 3) return { ...base, move: 'recommend_recovery', reason: '精力偏低，今天优先恢复或短版。', options: ['20 分钟短版', '步行和拉伸'], follow_up: { type: 'checkin', after_hours: 12 } };
  if (understanding.intent === 'commitment') return { ...base, move: 'celebrate_consistency', reason: '已记录明确承诺，按结果跟进。', options: [], follow_up: { type: 'commitment', after_hours: 3 } };
  if (understanding.intent === 'workout_log' && state.adherence.days_7 >= 5) return { ...base, move: 'celebrate_consistency', reason: '最近一周的执行连续性很好。', options: [], follow_up: null };
  if (interruption >= 3) return { ...base, move: 'review_and_restart', reason: '中断后先恢复最小节奏，不补作业。', options: ['今天只记录一项或走 20 分钟'], follow_up: { type: 'checkin', after_hours: 24 } };
  if (understanding.intent === 'meal_log' && state.nutrition.calorie_target != null && state.nutrition.calories > state.nutrition.calorie_target) return { ...base, move: 'suggest_next_meal', reason: '今天热量已超过目标，下一餐以稳定为主，不做极端补偿。', options: ['高蛋白、蔬菜和正常饮水'], must_avoid: ['跳过正餐', '极端节食'], follow_up: null };
  if (understanding.write_operation) return { ...base, move: 'request_record', reason: '记录已处理，下一步只需继续当前计划。', options: [], follow_up: null };
  return { ...base, move: 'ask_for_missing_context', reason: '需要先知道当前状态，才能给出可靠建议。', options: ['告诉我时间、疲劳或今天想解决的事'], follow_up: null };
}

function usesOvertimeShort(state, understanding) {
  const preference = findMemory(state.relevant_memory, 'preferred_strategy', content => content.trigger === 'overtime' && content.strategy === 'short_workout');
  const currentSignal = Number(understanding.state_signals?.work_stress || understanding.state_signals?.work_pressure || 0) >= 4;
  return Boolean(preference && currentSignal);
}

module.exports = { decide };
