function renderDecision({ decision, state, action, understanding = {} }) {
  const plan = decision.options?.[0];
  if (decision.move === 'offer_full_workout') return formatPlan('今天按完整计划来：', plan, '练完回我：完成情况 + RPE。', progressionLine(state.training_progress?.primary));
  if (decision.move === 'offer_short_workout') return formatPlan(shortWorkoutTitle(decision, state), plan, '完成就算赢，别补作业。');
  if (decision.move === 'offer_reschedule') {
    if (action?.result?.staged) return `可以改到 ${action.result.toDate}，训练内容保持 ${action.result.workoutType}。\n回复「确认改期」后，我才会调整提醒。`;
    return '可以改期，但别把一周练成补作业。\n回复「确认改期」后，我会只顺延这一次。';
  }
  if (decision.move === 'suggest_next_meal') return `${decision.reason}\n下一餐选：${decision.options[0]}。`;
  if (decision.move === 'recommend_recovery') return `今天先不硬顶。\n${decision.reason}\n做轻松步行、拉伸或休息；疼痛加重请停止训练并寻求专业医疗建议。`;
  if (decision.move === 'review_and_restart') return '中断几天不需要补齐所有记录。\n今天只做一件小事：走 20 分钟，或报一餐。明天我再接着带你回节奏。';
  if (decision.move === 'acknowledge_and_continue' || decision.move === 'request_record' || decision.move === 'celebrate_consistency') {
    if (action?.type === 'list_memory') return memoryListReply(action.result);
    if (action?.type === 'forget_memory') return memoryForgetReply(action.result);
    if (action?.type === 'set_memory_capture') return action.result.paused ? '已暂停长期偏好记忆。\n体重、饮食和训练记录仍会正常保存；恢复时对我说「恢复记忆」。' : '长期偏好记忆已恢复。\n以后只保存你明确表达、会影响教练安排的偏好。';
    if (action?.type === 'explain_latest_decision') return decisionExplanationReply(action.result);
    if (action?.type === 'correct_latest_workout_rpe') return `已把上一条训练的 RPE 改为 ${action.result.rpe}。\n后续训练量会按这个疲劳记录判断。`;
    if (action?.result?.corrected) return `已把刚才那餐改成${action.result.replacement}，没有新增记录。`;
    if (action?.result?.undone) return `已撤销刚才的${action.result.target}记录。`;
    if (action?.type === 'log_weight') return weightReply(action.result, state);
    if (action?.type === 'log_meal_text' || action?.type === 'log_meal_image') return mealReply(action.result, state);
    if (action?.type === 'log_workout') return workoutReply(action.result, state);
    if (understanding.memory_observations?.length) return memoryReply(understanding.memory_observations);
    if (action?.type === 'upsert_checkin') return checkinReply(action.result);
    if (action?.type === 'create_commitment') return '承诺已记下。\n到点我会看结果跟进；完成了就不催。';
    if (action?.type === 'close_active_commitments') return '收到，不再催你这件事。\n需要重新安排时直接告诉我。';
    if (action?.type === 'confirm_reschedule' && action.result?.confirmed) return `已把 ${action.result.workoutType} 调到 ${action.result.toDate}。\n原日期不再提醒；到新日期我会按新安排带你练。`;
    if (action?.type === 'confirm_reschedule' && action.result?.reason === 'target_has_training') return `目标日 ${action.result.targetDate} 已有训练，避免把两份训练堆在一起。\n换一天再说，我会重新安排。`;
    return '收到，已经记下。\n下一步按今天的节奏继续，不用额外加码。';
  }
  if (decision.reason.includes('图片识别把握不够')) return '图片里的食物我还没把握，先不写入。\n回复「确认」按当前估算记录，或直接补一句食物名称。';
  if (decision.reason.includes('识别置信度不足')) return '这句话还不足以帮你记一餐。\n直接补食物名称就行，比如「牛肉饭」。';
  if (decision.reason.includes('焦虑')) return '先别把今天判成失败。\n说说你最担心的是体重、吃多了，还是没练成？我们只处理这一件。';
  if (decision.reason.includes('动作技术')) return '这个可以一起拆。\n告诉我是动作轨迹、发力感，还是哪里不舒服；疼痛时先别硬练。';
  if (decision.reason.includes('出差是你反复')) return '你之前提过出差容易打乱训练。\n今天是在酒店、附近有健身房，还是想改期？我按条件给你最低成本版本。';
  return chatFallback(understanding, state);
}
function chatFallback(understanding) { if (understanding.intent === 'casual_greeting') return '在。今天先不用交作业，想聊什么就说。'; const variants = [
  '你按自己的方式说，我会跟上。',
  '不用整理成报告，说人话就行。',
  '现在更需要吐槽、复盘，还是一个能立刻做的小动作？',
  '今天不用急着找答案。先说说你最挂心的事。'
]; const text = String(understanding.entities?.text || '').trim(); const subject = text.slice(0, 24); const index = hash(text); const openings = [
  `我在。「${subject}」先放这儿。`,
  `收到，先不急着处理「${subject}」。`,
  `关于「${subject}」，我们慢一点。`,
  `好，「${subject}」这件事我听到了。`
]; const closings = [`先别急着替「${subject}」下结论。`, `「${subject}」先说到这儿也行。`, `「${subject}」这件事，我们慢一点。`, `想继续聊「${subject}」，我都在。`]; return text ? `${openings[index % openings.length]}\n${variants[(index >>> 2) % variants.length]} ${closings[(index >>> 4) % closings.length]}` : variants[0]; }
function hash(text) { return [...text].reduce((sum, char) => ((sum * 31) + char.charCodeAt(0)) >>> 0, 0); }
function weightReply(result, state) { const trend = state.weight_trend || {}; if (trend.samples >= 7 && trend.weight_14d_change != null && Math.abs(trend.weight_14d_change) < 0.2) return `${result.weightKg}kg 已记录。\n近两周趋势基本没动，先把训练出勤和饮食记录守住，不急着砍热量。`; if (result.delta > 0) return `${result.weightKg}kg 已记录，比上次高 ${result.delta.toFixed(1)}kg。\n单日波动先不下结论，今天照常吃、照常动就好。`; if (result.delta < 0) return `${result.weightKg}kg 已记录，比上次轻 ${Math.abs(result.delta).toFixed(1)}kg。\n继续按原节奏，不需要因为一次下降额外加码。`; return `${result.weightKg}kg 已记录。\n这是一条趋势数据，不是今天表现的判决。`; }
function mealReply(result, state) { const total = Math.round(result.daily.calories); const target = state.nutrition.calorie_target; const mock = result.confidence === 'mock' ? '\n测试模拟识别，别当成真实看图结论。' : ''; if (target && total > target) return `这餐先按估算记：约 ${Math.round(result.totals.calories)} kcal，蛋白 ${Math.round(result.totals.protein)}g。\n今天约 ${total}/${target} kcal；下一餐正常吃高蛋白和蔬菜，不用饿自己补偿。${mock}`; return `这餐先按估算记：约 ${Math.round(result.totals.calories)} kcal，蛋白 ${Math.round(result.totals.protein)}g。\n今天累计约 ${total}${target ? `/${target}` : ''} kcal；下一餐优先把蛋白补稳。${mock}`; }
function workoutReply(result, state) {
  const detail = formatRecordedExercises(result.exercises);
  const progress = formatProgress(result.progress);
  const suffix = [detail, progress].filter(Boolean).join('\n');
  if (state.had_active_workout_commitment) return `训练已记录，RPE ${result.rpe ?? '未填'}。\n你把答应自己的事做完了，今晚只管吃饭、洗澡、休息。${suffix ? `\n${suffix}` : ''}`;
  if (result.rpe >= 9) return `训练已记录，RPE ${result.rpe}。\n强度已经够高，今天到这里，不追加动作。${suffix ? `\n${suffix}` : ''}`;
  return `训练已记录，RPE ${result.rpe ?? '未填'}。\n完成就够了，恢复比再补一点训练更重要。${suffix ? `\n${suffix}` : ''}`;
}
function formatRecordedExercises(exercises = []) {
  if (!exercises.length) return '';
  return `动作已存档：${exercises.slice(0, 2).map(item => `${item.name}${item.weight != null ? ` ${item.weight}kg` : ''} × ${item.reps.join('/')}`).join('；')}${exercises.length > 2 ? '。' : ''}`;
}
function formatProgress(progress = []) {
  const item = progress.find(value => value.status === 'added_weight' || value.status === 'added_reps');
  if (!item) return '';
  if (item.status === 'added_weight') return `${item.name} 比上次加重了，下一次先保持动作质量。`;
  return `${item.name} 同重量完成次数更多，进步已记下。`;
}
function checkinReply(result) { if (result.pain >= 4) return '身体状态已记下。\n今天优先恢复，不需要向原计划证明什么。'; if (result.sleep_hours != null && result.sleep_hours < 6) return `昨晚睡 ${result.sleep_hours} 小时这件事我记住了。\n今天按低配版走，别硬顶完整训练。`; return '今天的状态已记下。\n我会按你的精力和时间给计划降级，不让你硬顶。'; }
function shortWorkoutTitle(decision, state) {
  if (decision.reason.includes('之前说加班时短版')) return '按你之前的习惯，今天用短版：';
  if (decision.reason.includes('上次短版已验证有效')) return '上次短版有效，今天继续用它：';
  if (decision.reason.includes('加班是你反复')) return '加班这关不硬扛，今天用短版：';
  if (decision.reason.includes('周末容易')) return '周末先守住出勤，今天用短版：';
  if (prefersGentleTone(state) && decision.reason.includes('不想练')) return '今天没电也正常。做短版就够：';
  return decision.reason.includes('不想练') ? '可以不想练，但别直接消失。今天做短版：' : '今天时间紧，做短版就够：';
}
function memoryReply(observations) {
  const labels = observations.map(item => item.content?.label).filter(Boolean);
  return labels.length ? `记住了：${labels.join('；')}。\n以后我会按这个方式带你，不用每次重新解释。` : '记住了。\n以后我会让这个偏好真正影响安排。';
}
function memoryListReply(items = []) {
  if (!items.length) return '目前没有保存长期教练记忆。\n体重、饮食和训练记录不属于这里，不受影响。';
  return ['我目前记得：', ...items.slice(0, 8).map((item, index) => `${index + 1}. ${item.content?.label || item.key}`), '要删除哪条，直接说「忘掉……」。'].join('\n');
}
function memoryForgetReply(result = {}) {
  if (!result.deleted) return '没有找到对应的长期记忆，所以没有删除任何内容。\n可以先问「你记得我什么？」';
  const labels = (result.items || []).map(item => item.content?.label).filter(Boolean);
  return `已忘掉：${labels.join('；') || `${result.deleted} 条记忆`}。\n之后不会再用它影响安排。`;
}
function decisionExplanationReply(result = {}) {
  if (!result.found) return '目前还没有上一条可解释的教练安排。';
  const memory = result.memory?.length ? `\n参考记忆：${result.memory.slice(0, 2).join('；')}。` : '';
  return `刚才这样安排，是因为：${result.reason || '当前状态和已确认计划。'}${memory}\n你可以要求短版、改期或恢复，我不会偷偷改长期计划。`;
}
function prefersGentleTone(state) { return state.relevant_memory?.some(item => item.category === 'tone_preference' && item.content?.style === 'gentle'); }
function formatPlan(title, plan, end = '练完回我：完成情况 + RPE。', guidance = '') { if (!plan?.exercises?.length) return `${title}\n今天没有固定训练，走 20 分钟也算完成。`; return [title, plan.type || '训练', ...plan.exercises.map((x, i) => `${i + 1}. ${x.name} ${x.target}`), guidance, end].filter(Boolean).join('\n'); }
function progressionLine(item) {
  if (!item) return '';
  const weight = item.weight == null ? '' : `${item.weight}kg`;
  if (item.move === 'increase_small') return `今天重点：${item.exercise_name} 上次 ${weight} 已完成目标上限；热身无痛且动作稳定时，可尝试最小档位加重。`;
  if (item.move === 'hold_weight') return `今天重点：${item.exercise_name} 上次 RPE 偏高；本次保持 ${weight || '当前重量'}，不加组。`;
  return `今天重点：${item.exercise_name} 上次 ${weight} ${item.reps.join('/')}；先保持重量，把次数做稳。`;
}
module.exports = { renderDecision };
