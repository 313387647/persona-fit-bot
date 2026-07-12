function route(text) {
  const t = String(text || '').trim();
  const weight = t.match(/^(?:weight|体重|today|今天)?\s*(\d{2,3}(?:\.\d)?)\s*(?:kg|公斤)?$/i);
  if (weight) return { type: 'weight_log', weightKg: Number(weight[1]) };
  if (/lunch|dinner|meal|午饭|晚饭|吃/.test(t)) return { type: 'meal_text', mealType: /dinner|晚/.test(t) ? 'dinner' : 'lunch', text: t };
  if (/workout done|练完|rpe|bench|squat|卧推|深蹲/i.test(t)) return workoutIntent(t);
  if (/不想练|不想去|懒得练|不想动|想躺|算了吧|不去了/.test(t)) return { type: 'user_lazy', text: t };
  if (/焦虑|难受|压力大|崩溃|害怕|内疚|吃多了|胖了怎么办/.test(t)) return { type: 'user_anxious', text: t };
  if (/plan|练什么|练啥|今天.*练(?:什么|啥|吗|哪)|training/i.test(t)) return { type: 'ask_plan', text: t };
  if (/^(?:你好|嗨|哈喽|在吗|在不在|有人吗|hi|hello)[！!？?。.]?$/i.test(t)) return { type: 'casual_greeting', text: t };
  return { type: 'chat', text: t };
}

function workoutIntent(text) {
  const rpe = text.match(/rpe\s*(\d{1,2})/i);
  const nums = [...text.matchAll(/(\d+(?:\.\d+)?)/g)].map(match => Number(match[1]));
  return {
    type: 'workout_done',
    rpe: rpe ? Number(rpe[1]) : null,
    exercises: [{ name: 'reported exercise', weight: nums[0] > 15 ? nums[0] : null, reps: nums.filter(number => number <= 50) }],
    text
  };
}

module.exports = { route, workoutIntent };
