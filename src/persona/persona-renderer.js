function renderDecision({ decision, state, action }) {
  const plan = decision.options?.[0];
  if (decision.move === 'offer_full_workout') return formatPlan('今天按完整计划来：', plan);
  if (decision.move === 'offer_short_workout') return formatPlan(decision.reason.includes('不想练') ? '可以不想练，但别直接消失。今天做短版：' : '今天时间紧，做短版就够：', plan, '完成就算赢，别补作业。');
  if (decision.move === 'offer_reschedule') return '可以改期，但别把一周练成补作业。\n回复「确认改期」后，我会只顺延这一次。';
  if (decision.move === 'recommend_recovery') return `今天先不硬顶。\n${decision.reason}\n做轻松步行、拉伸或休息；疼痛加重请停止训练并寻求专业医疗建议。`;
  if (decision.move === 'review_and_restart') return '中断几天不需要补齐所有记录。\n今天只做一件小事：走 20 分钟，或报一餐。明天我再接着带你回节奏。';
  if (decision.move === 'acknowledge_and_continue' || decision.move === 'request_record' || decision.move === 'celebrate_consistency') {
    if (action?.type === 'correct_latest_workout_rpe') return `已把上一条训练的 RPE 改为 ${action.result.rpe}。\n后续训练量会按这个疲劳记录判断。`;
    if (action?.result?.corrected) return `已把刚才那餐改成${action.result.replacement}，没有新增记录。`;
    if (action?.result?.undone) return `已撤销刚才的${action.result.target}记录。`;
    if (action?.type === 'log_weight') return `${action.result.weightKg}kg 已记录。\n下一步按今天的节奏继续，不用额外加码。`;
    if (action?.type === 'log_meal_text') return `这餐先按估算记：约 ${Math.round(action.result.totals.calories)} kcal，蛋白 ${Math.round(action.result.totals.protein)}g。\n下一餐优先补蛋白。`;
    if (action?.type === 'log_workout') return `训练已记录，RPE ${action.result.rpe ?? '未填'}。\n今天这条线没断，恢复也要跟上。`;
    if (action?.type === 'upsert_checkin') return '今天的状态已记下。\n我会按你的精力和时间给计划降级，不让你硬顶。';
    if (action?.type === 'create_commitment') return '承诺已记下。\n到点我会看结果跟进；完成了就不催。';
    if (action?.type === 'close_active_commitments') return '收到，不再催你这件事。\n需要重新安排时直接告诉我。';
    return '收到，已经记下。\n下一步按今天的节奏继续，不用额外加码。';
  }
  return '我需要一点关键信息，才能给你靠谱建议。\n告诉我今天可用时间、疲劳或最想解决的一件事。';
}
function formatPlan(title, plan, end = '练完回我：完成情况 + RPE。') { if (!plan?.exercises?.length) return `${title}\n今天没有固定训练，走 20 分钟也算完成。`; return [title, plan.type || '训练', ...plan.exercises.map((x, i) => `${i + 1}. ${x.name} ${x.target}`), end].join('\n'); }
module.exports = { renderDecision };
