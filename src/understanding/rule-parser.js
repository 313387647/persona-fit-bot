const { understanding } = require('./schemas');
const { parseTemporalReference } = require('../utils/date');

function parseRuleMessage(text = '', config = {}) {
  const t = String(text).trim();
  const signals = stateSignals(t);
  const base = { entities: {}, user_state_signals: signals };
  if (!t) return understanding({ ...base, intent: 'unknown', confidence: 0.1 });

  if (/你记得我什么|记得我哪些|查看(?:我的)?记忆|列出(?:我的)?记忆/.test(t)) return understanding({ ...base, intent: 'memory_list', operation: 'query', confidence: 0.99, write_operation: { type: 'list_memory' } });
  if (/恢复(?:长期)?记忆|继续记住(?:我的)?偏好|重新开启记忆/.test(t)) return understanding({ ...base, intent: 'memory_resume', operation: 'update', confidence: 0.99, write_operation: { type: 'set_memory_capture', paused: false } });
  if (/以后不要记|暂停(?:长期)?记忆|别再记住(?:我的)?偏好/.test(t)) return understanding({ ...base, intent: 'memory_pause', operation: 'update', confidence: 0.99, write_operation: { type: 'set_memory_capture', paused: true } });
  if (/(?:忘掉|删除|清除).*(?:加班|出差|周末|提醒|催|语气|毒舌|温柔|短版)/.test(t)) return understanding({ ...base, intent: 'memory_forget', operation: 'update', confidence: 0.98, entities: { text: t }, write_operation: { type: 'forget_memory', text: t } });
  if (/为什么.*(?:短版|恢复|改期|这样安排|这么安排|提醒|催)|为什么今天/.test(t)) return understanding({ ...base, intent: 'decision_explain', operation: 'query', confidence: 0.98, write_operation: { type: 'explain_latest_decision' } });

  const correction = t.match(/刚才(?:的)?(?:不是|不对)[^，,。]*?(鸡腿饭|鸡肉饭|鸡肉|鸡腿)[，,，。\s]*(?:是|改成|应该是)?\s*(牛肉饭|牛肉|[^，,。]{2,20})/);
  if (correction) return understanding({ ...base, intent: 'meal_correction', operation: 'correct', confidence: 0.96, entities: { from: correction[1], to: correction[2] }, write_operation: { type: 'correct_latest_meal', replacement: correction[2] } });
  const undo = t.match(/撤销(?:刚才|刚刚|今天|上一条)?(?:的)?(午饭|晚饭|体重|训练)/);
  if (undo) return understanding({ ...base, intent: 'undo', operation: 'undo', confidence: 0.96, entities: { target: undo[1] }, write_operation: { type: 'undo_latest', target: undo[1] } });
  if (/^(?:确认|好的，?确认|确认一下).*(?:改期|顺延)|^(?:确认改期|确认顺延)$/.test(t)) return understanding({ ...base, intent: 'reschedule_confirmed', operation: 'update', confidence: 0.98, write_operation: { type: 'confirm_reschedule' } });
  const rpeCorrection = t.match(/(?:刚才|上一条)?.*?(?:训练)?.*?RPE\s*(?:改成|改为)\s*(\d{1,2})/i);
  if (rpeCorrection) return understanding({ ...base, intent: 'workout_rpe_correction', operation: 'correct', confidence: 0.95, entities: { rpe: Number(rpeCorrection[1]) }, write_operation: { type: 'correct_latest_workout_rpe', rpe: Number(rpeCorrection[1]) } });

  const temporalReference = /后天|明天|明早|今晚|晚点|下周[一二三四五六日天]|这周末|本周末|下个月第(?:一|1)周|\d{1,2}\s*月\s*\d{1,2}\s*[日号]?|(?:\d+|[一二两三四五六七八九十]{1,3})\s*(?:个)?小时后|下班(?:后|以后)|(?:\d{1,2}|[一二两三四五六七八九十]{1,3})\s*点/;
  const requestsReschedule = /改期|改到|换到/.test(t) && temporalReference.test(t) && !/(?:别|不要|不).{0,6}(?:改期|改到|换到)/.test(t);
  if (requestsReschedule) {
    const temporal = parseTemporalReference(t, { commitmentType: 'workout', config });
    return understanding({ ...base, intent: 'reschedule_request', operation: 'update', confidence: 0.94, requires_confirmation: true, entities: { text: t, ...temporal }, write_operation: { type: 'stage_reschedule', requested_text: t, ...temporal } });
  }
  if (/已经练完|练完了/.test(t) && /别再提醒|不用再催|别催了/.test(t)) return understanding({ ...base, intent: 'workout_log', operation: 'create', confidence: 0.95, entities: { text: t, rpe: rpe(t) }, write_operation: { type: 'log_workout', text: t, rpe: rpe(t) } });
  if (/别再提醒|不用再催|别催了|今天不练了|今天就不练/.test(t)) return understanding({ ...base, intent: 'decline_followup', operation: 'update', confidence: 0.98, write_operation: { type: 'close_active_commitments', reason: 'user_declined', commitment_type: 'workout' } });

  if (/(?:怎么|如何|为啥|为什么|吗[？?]?|[？?])/.test(t)) {
    const intent = /卧推|深蹲|硬拉|动作/.test(t) ? 'exercise_question' : /练什么|练啥|训练计划|plan/i.test(t) ? 'ask_plan' : 'query';
    return understanding({ ...base, intent, operation: 'query', confidence: 0.98 });
  }

  const minutes = t.match(/(?:只有|大概|约)?\s*(\d{1,3})\s*分钟/);
  if (/加班|没时间|赶时间|只有.*分钟/.test(t) && minutes) return understanding({ ...base, intent: 'short_workout_request', operation: 'query', confidence: 0.95, entities: { text: t, available_minutes: Number(minutes[1]) }, user_state_signals: { ...signals, available_minutes: Number(minutes[1]), work_stress: 7 } });
  if (/累死|累爆|精疲力竭|身体很累/.test(t)) return understanding({ ...base, intent: 'user_fatigued', operation: 'none', confidence: 0.9, user_state_signals: { ...signals, energy: Math.min(Number(signals.energy || 5), 2), notes: t } });
  if (/不想练|不想去|懒得练|不想动|想躺|算了吧|不去了/.test(t)) return understanding({ ...base, intent: 'user_lazy', operation: 'none', confidence: 0.95, entities: { text: t } });
  if (/焦虑|难受|压力大|崩溃|害怕|内疚|吃多了|胖了怎么办/.test(t)) return understanding({ ...base, intent: 'user_anxious', operation: 'none', confidence: 0.9 });

  if (Object.keys(signals).length) return understanding({ ...base, intent: 'daily_checkin', operation: 'update', confidence: 0.9, write_operation: { type: 'upsert_checkin', values: signals } });
  if (!/可能|尽量|看情况/.test(t) && temporalReference.test(t) && /(?:去练|去健身房|训练|锻炼|记录|称重|补训练)/.test(t)) {
    const type = /称重/.test(t) ? 'weight' : /记录/.test(t) ? 'record' : 'workout';
    const temporal = parseTemporalReference(t, { commitmentType: type, config });
    return understanding({ ...base, intent: 'commitment', operation: 'create', confidence: 0.94, entities: { text: t, commitment_type: type, ...temporal }, write_operation: { type: 'create_commitment', commitment_type: type, text: t, ...temporal } });
  }
  const weight = t.match(/^(?:体重|今天|早上)?\s*(\d{2,3}(?:\.\d)?)\s*(?:kg|公斤)?$/i);
  if (weight) return understanding({ ...base, intent: 'weight_log', operation: 'create', confidence: 0.99, entities: { weight_kg: Number(weight[1]) }, write_operation: { type: 'log_weight', weight_kg: Number(weight[1]) } });
  if (/^(?:午饭|晚饭|晚餐|早餐|我吃了|吃了|lunch|dinner)(?:[:：\s]|点东西|一些|一点)/i.test(t)) {
    const vague = /^(?:吃了|午饭|晚饭)\s*(?:点东西|一些|一点)?[。！!]?$/.test(t);
    return understanding({ ...base, intent: 'meal_log', operation: 'create', confidence: vague ? 0.45 : 0.9, entities: { text: t, meal_type: /晚饭|晚餐|dinner/i.test(t) ? 'dinner' : 'lunch' }, write_operation: { type: 'log_meal_text', text: t } });
  }
  if (/练完|训练完成|workout done/i.test(t)) return understanding({ ...base, intent: 'workout_log', operation: 'create', confidence: 0.9, entities: { text: t, rpe: rpe(t) }, write_operation: { type: 'log_workout', text: t, rpe: rpe(t) } });
  if (/练什么|练啥|今天\s*(?:练什么|练啥|练哪|做什么)|训练计划|plan/i.test(t)) return understanding({ ...base, intent: 'ask_plan', operation: 'query', confidence: 0.98 });
  return understanding({ ...base, intent: 'chat', operation: 'none', confidence: 0.55, entities: { text: t } });
}

function stateSignals(text) {
  const out = {};
  const sleep = text.match(/睡(?:了|眠)?\s*(\d+(?:\.\d+)?)\s*(?:小时|h)/); if (sleep) out.sleep_hours = Number(sleep[1]);
  const energy = text.match(/精力\s*(\d{1,2})/); if (energy) out.energy = Number(energy[1]);
  const soreness = text.match(/酸痛\s*(\d{1,2})|(?:腿|背|肩|胸|腰).{0,5}(?:很酸|酸得)/); if (soreness) out.soreness = soreness[1] ? Number(soreness[1]) : 6;
  const pain = text.match(/疼痛?\s*(\d{1,2})|(?:膝|腰|肩|胸|背).{0,5}(?:疼|刺痛)/); if (pain) out.pain = pain[1] ? Number(pain[1]) : 6;
  const minutes = text.match(/(\d{1,3})\s*分钟/); if (minutes && /时间|分钟|加班|练/.test(text)) out.available_minutes = Number(minutes[1]);
  if (/半小时/.test(text)) out.available_minutes = 30;
  if (/(?:今天|今晚|现在|正在|刚刚?|目前).{0,8}(?:加班|压力大)|加班(?:了|中|到\d|到[一二两三四五六七八九十]+点)/.test(text)) out.work_pressure = 4;
  if (Object.keys(out).length) out.notes = text;
  return out;
}
function rpe(text) { const match = text.match(/rpe\s*(\d{1,2})/i); return match ? Number(match[1]) : null; }
module.exports = { parseRuleMessage, stateSignals };
