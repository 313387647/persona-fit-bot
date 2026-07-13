function journey({ adherence, context }) { if ((adherence.interruption_days || 0) >= 3) return { stage: 'restart', label: '恢复节奏' }; if (context.workout) return { stage: 'completed', label: '已完成训练' }; if (context.isTrainingDay) return { stage: 'training_day', label: '训练日前进' }; return { stage: 'recovery', label: '恢复与记录' }; }
module.exports = { journey };
