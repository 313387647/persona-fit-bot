const { activeSkill } = require('../core/skill-manager');

function renderDecision({ decision = {}, state = {}, action = {}, understanding = {}, config = {}, styleSeed = '' } = {}) {
  const voice = voiceProfile(config, `${styleSeed}:${understanding.intent || ''}:${decision.move || ''}`);
  const plan = decision.options?.[0];

  if (decision.move === 'offer_full_workout') {
    return formatPlan(`${voice.planLead}今天按完整计划来：`, plan,
      '到馆后如果状态明显变差，直接说「短版」，不用硬把完整计划做完。\n练完按「动作 + 重量 + RPE」回我。',
      progressionLine(state.training_progress?.primary));
  }
  if (decision.move === 'offer_short_workout') {
    return formatPlan(shortWorkoutTitle(decision, state, voice), plan,
      '目标是把节奏接住，不是把自己练废。完成后回我：做了什么 + RPE。');
  }
  if (decision.move === 'offer_reschedule') {
    if (action?.result?.staged) return `${voice.direct}可以改到 ${action.result.toDate}，训练内容仍是 ${action.result.workoutType}。\n我先不动提醒，避免误改。\n回复「确认改期」后，这次调整才会生效。`;
    return `${voice.direct}可以改期，但不把一周练成补作业。\n确认后我只顺延这一次，原训练日也不会再催。\n回复「确认改期」就行。`;
  }
  if (decision.move === 'suggest_next_meal') return `${voice.mealLead}${decision.reason}\n下一餐就按这个方向：${decision.options?.[0] || '高蛋白、蔬菜和正常饮水'}。\n不用跳过正餐，更不用靠挨饿补偿。`;
  if (decision.move === 'recommend_recovery') return recoveryReply(decision, state, voice);
  if (decision.move === 'review_and_restart') return `${voice.restartLead}连续几天断线不等于前面的努力作废。\n今天只选一件：走 20 分钟，或认真记一餐。\n不用补齐过去；把下一次出现守住就够了。`;

  if (decision.move === 'acknowledge_and_continue' || decision.move === 'request_record' || decision.move === 'celebrate_consistency') {
    if (action?.type === 'list_memory') return memoryListReply(action.result);
    if (action?.type === 'forget_memory') return memoryForgetReply(action.result);
    if (action?.type === 'set_memory_capture') return action.result.paused
      ? '长期偏好记忆已暂停。\n体重、饮食和训练记录仍会正常保存；想恢复时说「恢复记忆」。'
      : '长期偏好记忆已恢复。\n以后只保存你明确表达、并且会影响教练安排的偏好。';
    if (action?.type === 'explain_latest_decision') return decisionExplanationReply(action.result);
    if (action?.type === 'correct_latest_workout_rpe') return `上一条训练的 RPE 已改为 ${action.result.rpe}。\n这会影响后续的恢复判断；今天不用再补说明。`;
    if (action?.result?.corrected) return `刚才那餐已改成${action.result.replacement}，没有新增记录。\n营养汇总也已经按新餐食重算。`;
    if (action?.result?.undone) return `刚才的${action.result.target}记录已撤销。\n今天的汇总会自动回到撤销后的数据，不用你手动补。`;
    if (action?.type === 'log_weight') return weightReply(action.result, state, voice);
    if (action?.type === 'log_meal_text' || action?.type === 'log_meal_image') return mealReply(action.result, state, voice);
    if (action?.type === 'log_workout') return workoutReply(action.result, state, voice);
    if (understanding.memory_observations?.length) return memoryReply(understanding.memory_observations, voice);
    if (action?.type === 'upsert_checkin') return checkinReply(action.result, voice);
    if (action?.type === 'create_commitment') return `${voice.commitmentLead}承诺已经记下。\n到点我会看结果再跟进；你做完了，我就安静。`;
    if (action?.type === 'close_active_commitments') return '收到，今天这件事不再催。\n你需要改期、短版或恢复时直接说，我按你的选择处理。';
    if (action?.type === 'confirm_reschedule' && action.result?.confirmed) return `已把 ${action.result.workoutType} 调到 ${action.result.toDate}。\n原日期不再提醒；新日期我会按这份计划接着带你练。`;
    if (action?.type === 'confirm_reschedule' && action.result?.reason === 'target_has_training') return `目标日 ${action.result.targetDate} 已有训练。\n两份训练堆在一起没有必要，换一天再说，我会重新排。`;
    return `${voice.acknowledge}\n下一步按今天的节奏继续，不需要额外加码。`;
  }

  if (decision.reason?.includes('图片识别把握不够')) return '图片我看到了，但这次把握不够，先不乱记。\n回复「确认」按当前估算写入，或者补一句食物名称，我再帮你算。';
  if (decision.reason?.includes('识别置信度不足')) return '这句话还不够让我安全地记一餐。\n补一个食物名就行，例如「牛肉饭」；我不想靠猜把数据写歪。';
  if (decision.reason?.includes('焦虑')) return `${voice.comfortLead}先别把今天判成失败。\n你现在最担心的是体重、吃多了，还是没练成？我们只处理最前面的那一件。`;
  if (decision.reason?.includes('动作技术')) return '这个可以一起拆。\n告诉我是动作轨迹、发力感，还是哪里不舒服；如果是疼痛，先别用训练硬顶。';
  if (decision.reason?.includes('出差是你反复')) return '我记得出差容易打乱你的训练。\n今天是在酒店、附近有健身房，还是想直接改期？给我条件，我给你最低成本版本。';
  return chatFallback(understanding, voice);
}

function recoveryReply(decision, state, voice) {
  const readiness = state.readiness || {};
  const reason = decision.reason || '今天的恢复状态不适合完整训练。';
  const options = (decision.options || []).filter(Boolean);
  const reported = [
    readiness.sleep_hours != null ? `睡眠 ${readiness.sleep_hours} 小时` : '',
    readiness.energy != null ? `精力 ${readiness.energy}/5` : '',
    readiness.soreness ? `酸痛 ${readiness.soreness}/10` : '',
    readiness.pain ? `疼痛 ${readiness.pain}/10` : ''
  ].filter(Boolean).join('，');
  return [
    voice.recoveryLead,
    reported ? `我记录到：${reported}。` : '',
    reason,
    options.length ? `今天选一个就够：${options.join('；')}。` : '今天可以休息、轻松步行或做一点拉伸。',
    '不需要用硬顶证明自律。疼痛加重、突发或影响活动时，停止训练并咨询专业医疗人员。'
  ].filter(Boolean).join('\n');
}

function chatFallback(understanding, voice) {
  const text = String(understanding.entities?.text || '').trim();
  if (understanding.intent === 'casual_greeting' || /^(?:你好|在吗|嗨|hi)$/i.test(text)) {
    return `${voice.greeting}\n今天不用一上来交作业。想聊天、想吐槽，或者只说一句「不想动」都可以。\n我会按你真实的状态接住，不会擅自给你加码。`;
  }
  if (!text) return `${voice.greeting}\n说人话就行。现在是想复盘、想吐槽，还是要一个马上能做的小动作？`;
  const subject = text.length > 42 ? `${text.slice(0, 42)}…` : text;
  const index = Number(voice.chatVariant || 0);
  const openings = [
    `「${subject}」我收下了。`,
    `我听见你在说：「${subject}」。`,
    `先把「${subject}」放在这里，不急着下结论。`,
    `好，这句「${subject}」不用一个人扛。`
  ];
  const middles = [
    '你想先把它讲明白，还是让我直接给一个现实一点的下一步？',
    '现在更需要有人听你说，还是需要把事情拆小一点？',
    '我们可以先不谈计划，只把眼前最麻烦的部分理出来。',
    '今天不必同时解决所有事，挑最影响你的那一件就够。'
  ];
  const closings = [
    `你把「${subject}」里最难的那一段说出来，我就从那里接着带。`,
    `关于「${subject}」，想到哪说到哪，不用整理成长报告。`,
    `如果现在还不想处理「${subject}」也没关系，我会在这里。`,
    `等你想动的时候，我们再把「${subject}」拆成做得动的一步。`
  ];
  return `${openings[index]}\n${middles[(index + 1) % middles.length]}\n${closings[(index + 2) % closings.length]}`;
}

function weightReply(result, state, voice) {
  const trend = state.weight_trend || {};
  if (trend.samples >= 7 && trend.weight_14d_change != null && Math.abs(trend.weight_14d_change) < 0.2) return `${voice.weightLead}${result.weightKg}kg 已记录。\n近两周趋势基本没动，先守住训练出勤和饮食记录，不急着砍热量。\n接下来的一步：下一餐照常吃，把蛋白质补稳。`;
  if (result.delta > 0) return `${voice.weightLead}${result.weightKg}kg 已记录，比上次高 ${result.delta.toFixed(1)}kg。\n单日波动不判输赢，水分、盐和前一晚吃的都会影响。\n今天照常吃、照常动，不用补偿。`;
  if (result.delta < 0) return `${voice.weightLead}${result.weightKg}kg 已记录，比上次轻 ${Math.abs(result.delta).toFixed(1)}kg。\n可以小小得意一下，但别因为一次下降乱加码。\n午饭照常记，我继续看趋势。`;
  return `${voice.weightLead}${result.weightKg}kg 已记录。\n这是趋势的一块拼图，不是今天表现的判决。\n今天先把吃的和训练按原节奏走。`;
}

function mealReply(result, state, voice) {
  const total = Math.round(result.daily.calories);
  const target = state.nutrition.calorie_target;
  const proteinTarget = state.nutrition.protein_target;
  const protein = Math.round(result.daily.protein || 0);
  const missingProtein = proteinTarget ? Math.max(0, Math.round(proteinTarget - protein)) : null;
  const mock = result.confidence === 'mock' ? '\n这是测试模拟识别，不当作真实看图结论。' : '';
  const mealLine = `这餐先按估算记：约 ${Math.round(result.totals.calories)} kcal，蛋白 ${Math.round(result.totals.protein)}g。`;
  if (target && total > target) return `${voice.mealLead}${mealLine}\n今天累计约 ${total}/${target} kcal。下一餐回到高蛋白和蔬菜就行，不跳过正餐，也不用饿自己。${mock}`;
  return `${voice.mealLead}${mealLine}\n今天累计约 ${total}${target ? `/${target}` : ''} kcal${proteinTarget ? `，蛋白 ${protein}/${proteinTarget}g` : ''}。\n${missingProtein ? `下一餐优先补约 ${missingProtein}g 蛋白，别拖到睡前临时补作业。` : '蛋白已经稳住，下一餐正常吃就好。'}${mock}`;
}

function workoutReply(result, state, voice) {
  const detail = formatRecordedExercises(result.exercises);
  const progress = formatProgress(result.progress);
  const suffix = [detail, progress].filter(Boolean).join('\n');
  if (state.had_active_workout_commitment) return `${voice.workoutLead}训练已记录，RPE ${result.rpe ?? '未填'}。\n你把答应自己的事做完了，今晚只管吃饭、洗澡、休息。${suffix ? `\n${suffix}` : ''}`;
  if (result.rpe >= 9) return `${voice.workoutLead}训练已记录，RPE ${result.rpe}。\n强度已经够高，今天到这里，不追加动作；晚饭、补水和睡眠才是后半场。${suffix ? `\n${suffix}` : ''}`;
  return `${voice.workoutLead}训练已记录，RPE ${result.rpe ?? '未填'}。\n完成就够了，恢复比多塞一个动作更重要。${suffix ? `\n${suffix}` : ''}`;
}

function formatRecordedExercises(exercises = []) {
  if (!exercises.length) return '';
  return `动作已存档：${exercises.slice(0, 2).map(item => `${displayExercise(item.name)}${item.weight != null ? ` ${item.weight}kg` : ''} × ${item.reps.join('/')}`).join('；')}${exercises.length > 2 ? '。' : ''}`;
}
function formatProgress(progress = []) {
  const item = progress.find(value => value.status === 'added_weight' || value.status === 'added_reps');
  if (!item) return '';
  if (item.status === 'added_weight') return `${displayExercise(item.name)} 比上次加重了；下一次先保持动作质量。`;
  return `${displayExercise(item.name)} 同重量完成次数更多，进步已经记下。`;
}
function checkinReply(result, voice) {
  if (result.pain >= 4) return `${voice.recoveryLead}\n身体状态已记下。今天优先恢复，不需要向原计划证明什么。\n疼痛变化时继续告诉我，我会按状态调整。`;
  if (result.sleep_hours != null && result.sleep_hours < 6) return `${voice.recoveryLead}\n昨晚睡 ${result.sleep_hours} 小时我记住了。今天按低配版走，别硬顶完整训练。\n到馆前再觉得不对，直接改短版或恢复。`;
  return `${voice.acknowledge}\n今天的状态已记下。我会按你的精力和时间降级，不让你硬顶。`;
}
function shortWorkoutTitle(decision, state, voice) {
  if (decision.reason.includes('之前说加班时短版')) return `${voice.shortLead}按你之前的习惯，今天用短版：`;
  if (decision.reason.includes('上次短版已验证有效')) return `${voice.shortLead}上次短版有效，今天继续用它：`;
  if (decision.reason.includes('加班是你反复')) return `${voice.shortLead}加班这关不硬扛，今天用短版：`;
  if (decision.reason.includes('周末容易')) return `${voice.shortLead}周末先守住出勤，今天用短版：`;
  if (prefersGentleTone(state) && decision.reason.includes('不想练')) return '今天没电也正常。做短版就够：';
  return decision.reason.includes('不想练') ? `${voice.shortLead}可以不想练，但别直接消失。今天做短版：` : `${voice.shortLead}今天时间紧，做短版就够：`;
}
function memoryReply(observations, voice) {
  const labels = observations.map(item => item.content?.label).filter(Boolean);
  return labels.length ? `${voice.acknowledge}\n记住了：${labels.join('；')}。\n以后我会按这个方式带你，不用每次重新解释。` : '记住了。\n以后我会让这个偏好真正影响安排。';
}
function memoryListReply(items = []) { if (!items.length) return '目前没有保存长期教练记忆。\n体重、饮食和训练记录不属于这里，不受影响。'; return ['我目前记得：', ...items.slice(0, 8).map((item, index) => `${index + 1}. ${item.content?.label || item.key}`), '要删除哪条，直接说「忘掉……」。'].join('\n'); }
function memoryForgetReply(result = {}) { if (!result.deleted) return '没有找到对应的长期记忆，所以没有删除任何内容。\n可以先问「你记得我什么？」'; const labels = (result.items || []).map(item => item.content?.label).filter(Boolean); return `已忘掉：${labels.join('；') || `${result.deleted} 条记忆`}。\n之后不会再用它影响安排。`; }
function decisionExplanationReply(result = {}) { if (!result.found) return '目前还没有上一条可解释的教练安排。'; const memory = result.memory?.length ? `\n参考记忆：${result.memory.slice(0, 2).join('；')}。` : ''; return `刚才这样安排，是因为：${result.reason || '当前状态和已确认计划。'}${memory}\n你可以要求短版、改期或恢复；我不会偷偷改长期计划。`; }
function prefersGentleTone(state) { return state.relevant_memory?.some(item => item.category === 'tone_preference' && item.content?.style === 'gentle'); }
function formatPlan(title, plan, end = '练完回我：完成情况 + RPE。', guidance = '') { if (!plan?.exercises?.length) return `${title}\n今天没有固定训练，走 20 分钟也算完成。`; return [title, plan.type || '训练', ...plan.exercises.map((x, i) => `${i + 1}. ${displayExercise(x.name)} ${x.target}`), guidance, end].filter(Boolean).join('\n'); }
function progressionLine(item) { if (!item) return ''; const weight = item.weight == null ? '' : `${item.weight}kg`; if (item.move === 'increase_small') return `今天重点：${displayExercise(item.exercise_name)} 上次 ${weight} 已完成目标上限；热身无痛且动作稳定时，可尝试最小档位加重。`; if (item.move === 'hold_weight') return `今天重点：${displayExercise(item.exercise_name)} 上次 RPE 偏高；本次保持 ${weight || '当前重量'}，不加组。`; return `今天重点：${displayExercise(item.exercise_name)} 上次 ${weight} ${item.reps.join('/')}；先保持重量，把次数做稳。`; }

function voiceProfile(config, seed) {
  let profile = {};
  try { profile = activeSkill(config).profile || {}; } catch (_) { profile = {}; }
  const catgirl = profile.id === 'catgirl-fitness' || String(profile.tone || '').includes('cute');
  const picks = (values, salt) => values[hash(`${seed}:${salt}`) % values.length];
  if (!catgirl) return { planLead: '', direct: '', mealLead: '', restartLead: '', recoveryLead: '今天先把恢复放在第一位。', commitmentLead: '好，', acknowledge: '收到，已经记下。', greeting: '我在。', listenLead: '我听到了：', shortLead: '', weightLead: '', workoutLead: '', comfortLead: '先稳一下。' };
  return {
    planLead: picks(['行，', '好，', '训练时间到，'], 'plan'),
    direct: picks(['行，', '可以，', '好，这次听你的。'], 'direct'),
    mealLead: picks(['收到，', '好，这餐我接住了。', '行，先看重点。'], 'meal'),
    restartLead: picks(['先别装失踪，', '回来就好，', '没关系，'], 'restart'),
    recoveryLead: picks(['今天先别逞强。', '这次猫猫站恢复这一边。', '先把身体放在计划前面。'], 'recovery'),
    commitmentLead: picks(['好，', '行，', '记下了，'], 'commitment'),
    acknowledge: picks(['收到，', '好，我记下了。', '行，交给我。'], 'ack'),
    greeting: picks(['在。', '嗯，猫猫在线。', '我在这儿。'], 'greeting'),
    listenLead: picks(['我听到了：', '这句我收下了：', '好，先把这件事放这儿：'], 'listen'),
    shortLead: picks(['不和沙发讲道理了，', '今天走务实路线，', '先把门槛降下来，'], 'short'),
    weightLead: picks(['数字到了，', '好，', '晨间数据收下。'], 'weight'),
    workoutLead: picks(['练完回来报到，', '好，今天这条线没断。', '训练收工，'], 'workout'),
    comfortLead: picks(['先别急着责备自己。', '先把情绪和事实分开。', '我知道这会让人不舒服。'], 'comfort'),
    chatVariant: hash(`${seed}:chat`) % 4
  };
}
function displayExercise(name = '') { const key = String(name).trim().toLowerCase(); const map = { 'dumbbell bench press': '哑铃卧推', 'incline dumbbell press': '上斜哑铃卧推', 'lat pulldown': '高位下拉', row: '划船', 'machine row': '器械划船', 'shoulder press': '肩推', squat: '深蹲', 'leg press': '腿举', 'romanian deadlift': '罗马尼亚硬拉', core: '核心训练', 'incline walk': '坡度走', 'arm work': '手臂训练' }; return map[key] || name; }
function hash(text) { return [...String(text)].reduce((sum, char) => ((sum * 31) + char.charCodeAt(0)) >>> 0, 0); }

module.exports = { renderDecision, displayExercise, voiceProfile };
