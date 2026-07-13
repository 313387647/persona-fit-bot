# P0 Coaching Architecture

`orchestrator` is the only text-message workflow entry point:

`channel -> understanding -> event log -> coaching state -> decision -> safety validation -> action executor -> persona renderer -> channel`

The rule parser handles clear records and questions locally. Low-confidence write candidates do not reach the Action Executor. An optional LLM parser may only return a schema-validated understanding object; it never writes SQLite directly.

SQLite remains the source of truth. Migration `002_coaching_core.sql` adds check-ins, plan adjustments, commitments, memory, decisions, action events, and follow-up events without modifying legacy records. `coach_decisions` stores the state snapshot, decision, and safety result needed to explain an outcome later.

P0 deliberately limits decisions to the move catalog. Pain and repeated high RPE block progression. Training rescheduling is a two-step interaction: request first, explicit confirmation second. A completed or rescheduled training session suppresses the original training reminder.

The LLM is optional. When disabled or unavailable, the rule parser, deterministic decision engine, Action Executor, and short persona renderer keep recording, reminders, safety downgrades, and follow-up data operational.
