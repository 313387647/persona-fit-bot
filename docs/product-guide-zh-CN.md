# persona-fit-bot 产品介绍、教学与配置手册

`persona-fit-bot` 是一个本地优先、配置驱动的私人健身助理框架。它运行在用户自己的 Mac 上，以 SQLite 保存体重、饮食、训练、提醒和聊天审计记录；微信、Clawbot、wechat-acp 等只负责收发消息，不承载业务规则。

它不是 SaaS、不是网页后台，也不要求 Codex、Claude 或 VS Code 一直打开。正常运行时，实际进程是本机 Node.js 服务；macOS LaunchAgent 只负责在登录后把该服务拉起。

猫娘健身教练只是内置默认 Skill。用户可以改用 CEO 教练、温柔陪伴或自定义人格，而不改变数据库、提醒、渠道和训练记录逻辑。

## 1. 当前能力与边界

| 能力 | 当前状态 | 说明 |
| --- | --- | --- |
| 体重记录 | 可用 | 识别 `97.8`、`今天 97.8kg` 等简短输入，记录趋势基线。 |
| 文字饮食记录 | 可用 | 内置轻量关键词估算，始终以估算口径回复。 |
| 图片饮食记录 | Mock 可用 | 开发 Mock 可完整写库；真实视觉 provider 接口已预留，尚未内置任何云端视觉服务。 |
| 训练记录与 RPE | 可用 | 识别常见训练完成输入，写入训练与组数记录。 |
| 训练卡和提醒 | 可用 | Node 常驻 scheduler 按 `schedule.json` 执行，并用数据库去重。 |
| 微信 iLink Bot | 可用 | 内置本地长轮询 adapter，已经过真实收发验证。 |
| 通用命令式微信 adapter | 可用 | 可对接 Clawbot、wechat-acp 或任意可执行发送脚本。 |
| Console 回退 | 可用 | 没有配置渠道或渠道失败时，输出到终端。 |
| LLM 文本对话 | 可选可用 | 支持 OpenAI-compatible API，仅润色聊天和情绪场景；失败自动回退本地模板。 |
| 真实图片下载/视觉识别 | 预留 | 渠道必须先提供可读本地图片路径；iLink 若只给远程媒体，需要再实现下载层。 |

## 2. 产品工作方式

```mermaid
flowchart LR
  U[用户：微信或终端] --> C[渠道 Adapter]
  C --> I[src/core/incoming.js\n统一消息负载]
  I --> A[src/core/app.js\n协调入口]
  A --> R[意图路由与回复渲染]
  A --> S[业务 Services]
  S <--> D[(SQLite)]
  A --> O[渠道 Adapter 发送回复]
  Q[Node Scheduler] --> A
  K[Skill] --> R
```

核心边界如下：

- `src/channels/`：只做入站/出站传输和渠道状态，不写业务数据。
- `src/core/`：统一负载、识别意图、调度 service、根据 Skill 渲染短消息。
- `src/services/`：体重、餐食、训练、提醒、汇总、导入导出的业务规则。
- `src/db/`：SQLite 唯一事实来源。
- `skills/`：只定义表达风格，不允许直接写库、发消息或调度提醒。

## 3. 安装与首次启动

### 3.1 环境要求

- macOS，建议 Node.js 20 或更高版本。
- `npm`。
- 如使用微信 iLink，另需完成微信 iLink Bot 的二维码登录。

### 3.2 初始化

在项目根目录执行：

```bash
npm install
npm run setup
npm run configure
npm run init-db
npm run doctor
```

`setup` 只会把 `config/*.example.json` 复制成可编辑的本地 `config/*.json`，不会覆盖既有配置。`configure` 会在终端逐项询问基本档案、目标、提醒时间、每日主动跟进上限和 Skill；确认后才写入，并先备份已有配置。`doctor` 会检查配置、SQLite、当前渠道、Skill 和 LLM 开关。

没有微信配置时，先用 Console 模式验证：

```bash
node src/index.js message "97.8"
node src/index.js message "午饭：鸡腿饭，一杯无糖拿铁"
node src/index.js message "练完了，卧推20 10 10 8，RPE 7"
```

## 4. 配置文件说明

本地配置、数据库、日志、导出和备份默认都被 Git 忽略。分享项目时只提交示例文件，不提交真实 `config/*.json` 或凭据。

### 4.1 `config/app.json`

```json
{
  "app_name": "persona-fit-bot",
  "timezone": "Asia/Shanghai",
  "logical_day_start": "06:00",
  "database_path": "data/persona-fit-bot.db",
  "log_dir": "logs"
}
```

- `timezone`：用户 IANA 时区；提醒、承诺、近期对话静默和日期解析都以它为准，不依赖 Mac 的系统时区。
- `logical_day_start`：业务逻辑日的开始时间，默认 `06:00`。例如 `05:59` 的承诺跟进仍计入前一天的主动消息额度，`06:00` 起才计入新一天。
- `database_path`：相对项目根目录的 SQLite 路径。
- `data_dir`、`log_dir`、`default_channel`、`active_skill` 目前主要是应用元信息；实际运行的渠道和人格分别以 `channels.json` 与 `persona.json` 为准。

### 4.2 `config/user.profile.json`

```json
{
  "display_name": "Alex",
  "gender": "male",
  "height_cm": 179,
  "timezone": "Asia/Shanghai"
}
```

这是可分享框架的个人档案存放处。当前核心记录不依赖这些字段做医疗或热量计算；请勿把敏感信息提交到 Git。

### 4.3 `config/fitness.goal.json`

```json
{
  "main_goal": "fat_loss_and_fitness",
  "current_weight_kg": 98,
  "target_weight_kg": 90,
  "nutrition_targets": {
    "calories": 2150,
    "protein_g": 170
  },
  "feeding_window": {
    "enabled": true,
    "start": "12:00",
    "end": "20:00"
  },
  "training": {
    "days": ["Monday", "Wednesday", "Friday"],
    "default_start_time": "18:30",
    "weekly_plan": {
      "Monday": "Upper A",
      "Wednesday": "Lower",
      "Friday": "Upper B"
    },
    "workouts": {
      "Upper A": [
        { "name": "Dumbbell bench press", "target": "8-12 x 3" }
      ]
    }
  }
}
```

- `nutrition_targets`：餐食反馈和晚间汇总的目标值。
- `training.days`：仅训练日提醒的判断依据，星期名称必须使用 `Monday` 至 `Sunday`。
- `weekly_plan`：某个星期映射到训练类型。
- `workouts`：训练类型对应的动作列表，训练卡直接读取 `name` 与 `target`。

### 4.4 `config/schedule.json`

```json
{
  "quiet_hours": {
    "start": "22:30",
    "end": "07:00"
  },
  "reminders": [
    { "event_type": "morning_checkin", "time": "07:30", "enabled": true },
    { "event_type": "lunch", "time": "12:00", "enabled": true },
    { "event_type": "pre_workout", "time": "17:30", "enabled": true, "training_day_only": true },
    { "event_type": "training_card", "time": "18:20", "enabled": true, "training_day_only": true },
    { "event_type": "evening_summary", "time": "21:50", "enabled": true }
  ]
}
```

时间格式必须为 `HH:mm`。已内置的高价值事件是：

- `morning_checkin`：早安体重提醒。
- `lunch`：午餐提醒。
- `pre_workout`：训前提醒。
- `training_card`：训练卡。
- `evening_summary`：晚间总结。

`training_day_only: true` 会使用 `fitness.goal.training.days` 过滤。提醒日志在 `reminder_logs` 中以 `(event_type, logical_date)` 唯一，正常调度下同一天不会重复发送。可用下面命令查看转换后的 cron：

```bash
npm run schedule:list
```

`quiet_hours` 支持跨午夜时段。静态提醒和承诺跟进共享每日主动消息额度；用户刚主动聊过、处于勿扰时段或额度已满时，系统会静默或延后，而不是连续催促。用户明确表达“每天最多提醒 1 次”等偏好后，该偏好也会参与额度判断。

项目的 GitHub Actions 会在 Node.js 20 的干净环境中执行 `setup`、配置与 Skill 校验以及全量回归测试。日常使用不依赖 GitHub；它只是在代码改动后提供额外的发布检查。

### 4.5 长期记忆控制

系统只保存会影响后续教练安排的明确偏好和反复障碍。用户可直接在对话中控制它：

- `你记得我什么？`：列出当前可见记忆。
- `忘掉我加班时喜欢短版`：删除对应记忆。
- `以后不要记我的长期偏好`：暂停新增长期偏好记忆；体重、饮食和训练记录不受影响。
- `恢复记忆`：恢复长期偏好记忆。
- `为什么今天给我短版？`：说明最近一次决定的原因，以及用到了哪些记忆。

偏好句中的“加班”不会被当成今天正在加班，也不会误写成当天状态。长期记忆不会自行修改热量目标或长期训练计划。

### 4.6 `config/persona.json`

```json
{
  "active_skill": "catgirl-fitness",
  "language": "zh-CN",
  "max_reply_chars": 500,
  "style_overrides": []
}
```

真正决定当前表达方式的是 `active_skill`。`language`、`max_reply_chars` 与 `style_overrides` 是预留配置，不会替代 Skill 元数据。

自动化测试可用 `PERSONA_FIT_ACTIVE_SKILL=<skill-id>` 临时覆盖当前人格，不会写回 `persona.json`。

### 4.7 `config/channels.json`

Console 是零配置默认值：

```json
{
  "default": "console",
  "console": { "enabled": true },
  "wechat": { "enabled": false, "adapter": "command" }
}
```

运行时以 `channels.default` 决定渠道，而不是 `app.default_channel`。支持 `console` 与 `wechat` 两种选择。

#### A. 微信 iLink Bot adapter

完成 iLink 二维码登录后，凭据应由微信插件写入用户目录。不要把 token 复制到项目配置中。

```json
{
  "default": "wechat",
  "console": { "enabled": true },
  "wechat": {
    "enabled": true,
    "adapter": "ilink",
    "credentials_path": "~/.claude/channels/weixin/credentials.json",
    "state_dir": "~/.persona-fit-bot/wechat-ilink",
    "timeout_ms": 35000
  }
}
```

- `credentials_path`：含 `token`、`baseUrl`、账号标识的本机凭据文件。
- `state_dir`：持久化长轮询游标和最新会话上下文，目录权限为用户私有。
- iLink 回复需要上一条入站消息提供的 `context_token`。启动后，先从微信给机器人发送任意一条消息，再执行 `npm run channel:test`。
- 不要同时启动两个针对同一 Bot 的 iLink 长轮询消费者。

内置 adapter 会调用 iLink 的以下接口；通常不应手动调用：

| 接口 | 用途 |
| --- | --- |
| `POST /ilink/bot/getupdates` | 长轮询接收用户消息。 |
| `POST /ilink/bot/sendmessage` | 使用 `context_token` 在同一个会话中发送回复。 |

#### B. 通用命令式 adapter

用于 Clawbot、wechat-acp 或任何可执行的本地发送包装器：

```json
{
  "default": "wechat",
  "console": { "enabled": true },
  "wechat": {
    "enabled": true,
    "adapter": "command",
    "command": "/absolute/path/to/send-wrapper",
    "args": ["--text", "{{message}}"],
    "timeout_ms": 10000,
    "status_command": {
      "command": "/absolute/path/to/send-wrapper",
      "args": ["--status"]
    }
  }
}
```

出站调用契约是：`command` 接收渲染后的最终文本。`args` 中的 `{{message}}` 会被替换；若没有占位符，消息会自动作为最后一个参数追加。优先使用 `command + args`，不要依赖容易受空格影响的旧 `send_command` 字符串。

命令式 adapter 只有出站职责；入站桥仍需调用本项目的通用入口，见第 6 节。

### 4.8 `config/llm.json`

```json
{
  "enabled": false,
  "provider": "",
  "base_url": "",
  "api_key_env": "LLM_API_KEY",
  "model": "",
  "food_vision": {
    "enabled": false,
    "provider": "",
    "api_key_env": "FOOD_VISION_API_KEY"
  }
}
```

当前状态必须看清：

- 通用 LLM client 已支持 OpenAI-compatible `/chat/completions`。
- 默认只润色 `chat`、`casual_greeting`、`user_lazy`、`user_anxious`，不参与记录、计算、训练计划和提醒调度。
- LLM 超时、HTTP 失败、空响应或修改数字时，系统自动使用本地 Skill 模板。
- 食物视觉 adapter 仅内置开发 Mock；未内置 OpenAI、Claude、Gemini 或其他真实 provider。
- `food_vision.provider = "mock"` 只应用于开发，回复会明确写为“测试模拟识别”。
- 使用环境变量 `PERSONA_FIT_FOOD_VISION=mock` 可临时启用 Mock，而不修改本机配置。

## 5. 常用命令速查

| 命令 | 作用 |
| --- | --- |
| `npm run setup` | 生成缺失的本地配置。 |
| `npm run init-db` | 初始化 SQLite。 |
| `npm run doctor` | 检查配置、数据库、渠道、Skill、LLM 开关。 |
| `npm run start` | 启动常驻渠道监听和 Node scheduler。 |
| `npm run channel:status` | 查看当前渠道是否有效，最先用于排查渠道问题。 |
| `npm run channel:test` | 通过当前渠道发送固定健康检查消息；iLink 需已有入站上下文。 |
| `npm run llm:status` | 检查 LLM 是否启用、配置是否齐全，不显示密钥。 |
| `npm run llm:test` | 调用当前 LLM 做最小健康测试。 |
| `npm run migrate:gym-api -- --source ../GYM/.env` | 安全迁移旧 GYM 的 MiMo 本机配置。 |
| `npm run schedule:list` | 显示提醒与 cron 表达式。 |
| `node src/index.js message "97.8"` | 终端模拟文字消息。 |
| `node src/index.js reminder evening_summary --force` | 手动发送某类提醒，忽略当日去重。 |
| `npm run test:message` | 隔离验证体重、文字餐、训练。 |
| `npm run test:vision` | 用虚拟用户和视觉 Mock 验证图片餐记录。 |
| `npm run test:incoming` | 验证通用入站负载归一化。 |
| `npm run test:reminder` | 验证提醒和去重。 |
| `npm run test:smoke` | 覆盖配置、渠道回退、Skill、导入导出与 GYM 迁移。 |
| `npm run db:counts` | 查看每张业务表记录数。 |
| `npm run db:summary` | 查看总览。 |
| `npm run db:backup` | 复制当前 SQLite 到 `backups/`。 |
| `npm run db:export` | 导出 JSON 到 `exports/`。 |
| `node src/index.js db import <file>` | 预览导入。 |
| `node src/index.js db import <file> --yes` | 用导出内容替换当前业务数据。 |
| `npm run skill:list` | 列出可用人格。 |
| `npm run skill:use -- gentle-sister` | 切换人格。 |
| `npm run skill:create -- calm-coach --title "Calm Coach"` | 创建新 Skill。 |
| `npm run skill:validate` | 验证 Skill 结构。 |

所有 `npm run test:*` 都强制使用 Console 和 `tmp/` 下独立数据库，不会触碰真实数据库或向微信发消息。

## 6. 入站消息接口

所有渠道最终都应把消息交给 `src/core/incoming.js`。标准负载如下：

```json
{
  "source": "wechat",
  "type": "text",
  "text": "97.8",
  "image_path": null,
  "event": null,
  "channel_context": {
    "user_id": "optional-channel-user-id",
    "context_token": "optional-reply-context"
  },
  "timestamp": "2026-07-12T15:00:00.000Z"
}
```

允许的 `type`：

- `text`：普通文本，进入意图路由。
- `image`：餐食图片。必须尽量提供可读本地 `image_path`。
- `reminder`：系统提醒，必须携带 `event`。

为兼容机器人桥，归一化器同时接受：

| 标准字段 | 可接受别名 |
| --- | --- |
| `text` | `content`、`message`、`msg`、`body` |
| `image_path` | `imagePath`、`file_path`、`filePath` |
| `event` | `event_type`、`eventType` |
| `channel_context` | `channelContext` |

桥接程序可使用：

```bash
node src/index.js incoming "97.8"
node src/index.js incoming --json '{"content":"午饭：鸡腿饭"}'
node scripts/wechat-incoming.js --text "午饭：鸡腿饭"
node scripts/wechat-incoming.js --payload '{"type":"image","image_path":"/tmp/meal.jpg","text":"午饭"}'
node scripts/wechat-incoming.js --file payload.json
```

`scripts/wechat-incoming.js` 只把传输负载交给 core；它不允许渠道代码绕过 Service 或直接写 SQLite。

## 7. 业务服务与调用接口

下表是当前 Node 模块的稳定调用面。外部 adapter 应调用 `app.handleIncoming`，不应直接调用这些 Service；它们主要供 core、测试或后续扩展使用。

| 模块 | 主要函数 | 输入/输出 |
| --- | --- | --- |
| `weight-service` | `logWeight({ date, weightKg, note })` | 写入体重，返回当前值、上次体重、变化、7 条均值。 |
| `meal-service` | `estimateText(text)` | 返回估算食物项。 |
|  | `inferMealType(text)` | 返回 `lunch` 或 `dinner`。 |
|  | `logMeal({ date, mealType, source, imagePath, items, confidence, note })` | 写入餐食与项目，返回 totals 和当日营养。 |
|  | `getDailyNutrition(date)` | 返回 calories、protein、carbs、fat。 |
| `workout-service` | `todayWorkout(config, date)` | 返回当天计划类型和动作。 |
|  | `workoutCard(config, date, fallback)` | 返回适合聊天的训练卡文本。 |
|  | `logWorkout({ date, workoutType, exercises, rpe, notes })` | 写入训练和动作组。 |
| `reminder-service` | `sendReminder({ eventType, date, config, force })` | 生成并去重提醒；只返回消息，不负责渠道发送。 |
| `summary-service` | `dailySummary(date, config)` | 返回当日体重、餐食、训练和目标。 |
| `export-service` | `exportData()` / `importData(file, options)` | JSON 导出、预览/确认导入。 |
| `gym-migration-service` | `previewGymMigration(source)` / `migrateGym(source, options)` | 只读预览和导入旧 GYM SQLite 数据。 |
| `food-vision` | `analyzeFoodImage({ imagePath, hint, config })` | 返回 `{ ok, provider, source, confidence, items, totals }` 或失败状态。 |

### 7.1 餐食项接口

`logMeal` 与 food vision 的 `items` 使用以下结构：

```json
{
  "name": "chicken thigh",
  "estimated_amount": "150g",
  "estimated_calories": 320,
  "estimated_protein_g": 32,
  "estimated_carbs_g": 0,
  "estimated_fat_g": 20
}
```

图片结果必须是估算，不能把模型输出包装成精确称重数据。用户纠正食物名称或分量时，应以用户纠正为优先，再生成新的明确记录。

### 7.2 意图路由

`src/core/intent-router.js` 当前支持：

- `weight_log`：简短体重数字。
- `meal_text`：含 `lunch`、`dinner`、`meal`、`午饭`、`晚饭`、`吃` 的文字。
- `workout_done`：含 `练完`、`workout done`、`RPE`、常见动作词的消息。
- `ask_plan`：含 `plan`、`练什么`、`training` 的消息。
- `chat`：其他消息。

这是轻量规则解析，不是自然语言理解服务；复杂训练内容会在后续阶段增强解析。无法识别时，系统不会编造记录，而是返回普通对话提示。

## 8. 数据库设计

数据库默认在 `data/persona-fit-bot.db`。SQLite 是唯一事实来源，业务记录不依赖 Prompt、Markdown 文件或聊天上下文。

| 表 | 主要字段 | 用途 |
| --- | --- | --- |
| `weight_logs` | `date`、`weight_kg`、`note`、`created_at` | 体重日志。 |
| `meals` | `date`、`meal_type`、`source`、`image_path`、热量/蛋白/碳水/脂肪、`confidence`、`note` | 一餐的总量与来源。 |
| `meal_items` | `meal_id`、`name`、`estimated_amount`、宏量营养字段 | 一餐内的食物项目。 |
| `workouts` | `date`、`workout_type`、`status`、`rpe`、`duration_min`、`notes` | 一次训练。 |
| `exercise_sets` | `workout_id`、`exercise_name`、`weight`、`reps`、`set_index` | 动作组数据。 |
| `reminder_logs` | `event_type`、`logical_date`、`status`、`message` | 提醒去重审计；`(event_type, logical_date)` 唯一。 |
| `chat_events` | `direction`、`event_type`、`text`、`image_path`、`parsed_intent` | 入站调试与审计。 |
| `app_meta` | `key`、`value` | schema、导入和迁移元数据。 |

不要让模型直接执行 SQL。需要查询时，为 service 新增参数化查询；需要变更 schema 时，更新 `src/db/schema.sql` 并补回归测试。

## 9. Skill 人格系统

内置 Skill：`catgirl-fitness`、`ceo-coach`、`gentle-sister`。每个 Skill 目录必须包含：

```text
skills/<skill-id>/
├── SKILL.md
└── skill.json
```

`skill.json` 的最小示例：

```json
{
  "id": "calm-coach",
  "title": "Calm Coach",
  "description": "Short and supportive fitness coach.",
  "language": "en",
  "label": "Coach",
  "tone": "calm",
  "max_reply_chars": 500,
  "scenes": ["weight_logged", "meal_logged", "workout_logged", "chat"]
}
```

创建和验证：

```bash
npm run skill:create -- calm-coach --title "Calm Coach" --label Coach --tone calm --language en
npm run skill:validate
npm run skill:use -- calm-coach
```

Skill 可以影响标签、语气、语言和场景表达，不能直接读写数据库、调用微信、执行图片识别或创建定时任务。

Skill 还可以在 `skill.json` 中声明 `reply_templates`：每个场景拥有多组微信短行模板，渲染器只注入计算好的事实并限制长度。当前猫娘 Skill 已覆盖体重、饮食、训练、问候、训练卡、逃避训练和焦虑等场景。这是离线表达基础，不依赖 LLM。

## 10. 食物图片识别教学

### 10.1 开发 Mock

以下命令只用于本地验证，不会读取或分析真实图像：

```bash
PERSONA_FIT_CHANNEL=console \
PERSONA_FIT_FOOD_VISION=mock \
node src/index.js incoming --json '{"type":"image","image_path":"/tmp/lunch-chicken-rice.jpg","text":"午饭：鸡腿饭和拿铁"}'
```

Mock 会写入：

- `meals.source = image_mock`
- `meals.confidence = mock`
- 逐项营养数据和总量

用户侧回复会明确使用“测试模拟识别”和“大约”，防止开发数据被误认为真实视觉结论。

### 10.2 真实 provider 的扩展契约

未来的 provider adapter 应在 `src/llm/food-vision.js` 中实现，并返回：

```js
{
  ok: true,
  provider: 'provider-id',
  source: 'image_provider-id',
  confidence: 'low|medium|high|estimated',
  items: [/* 餐食项 */],
  totals: { calories, protein, carbs, fat }
}
```

失败时返回 `{ ok: false, status: 'not_configured|missing_image_path|unsupported_provider' }`，由 core 生成简短可理解回复。provider 不得直接写 SQLite；写库只能经 `meal-service.logMeal`。

图片通路必须先解决“渠道是否给出可读本地路径”。远程 URL、媒体 ID 或 Base64 下载、落盘、权限与清理属于渠道 adapter 的职责，不属于 meal service。

## 11. 微信运行教程

### 11.1 iLink Bot

1. 使用微信 iLink 插件完成二维码登录，确认凭据保存在本机。
2. 按第 4.6 节把 `channels.json` 切换为 `adapter: "ilink"`。
3. 运行：

   ```bash
   npm run doctor
   npm run channel:status
   npm run start
   ```

4. 在微信向机器人发送一条文字消息，例如 `97.8`。
5. 收到回复后，运行 `npm run channel:test` 验证主动出站回执。

`npm run start` 同时启动 iLink 长轮询和 scheduler。不要把 token、上下文文件或 `config/channels.json` 提交到仓库。

### 11.2 Clawbot / wechat-acp

1. 准备一个只负责发送文字的本地命令包装器。
2. 在 `channels.json` 中使用 `adapter: "command"` 和 `command + args`。
3. 让外部机器人在收到消息时调用 `scripts/wechat-incoming.js`，例如：

   ```bash
   node /absolute/path/persona-fit-bot/scripts/wechat-incoming.js \
     --payload '{"source":"wechat","content":"午饭：鸡腿饭"}'
   ```

4. 运行 `npm run channel:status`、`npm run channel:test` 进行检查。

## 12. 后台运行、日志、备份与迁移

### 12.1 macOS LaunchAgent

```bash
npm run macos:install-agent
launchctl print "gui/$(id -u)/com.persona-fit-bot"
```

安装脚本会先运行 setup、初始化数据库和 doctor，再创建 `~/Library/LaunchAgents/com.persona-fit-bot.plist`。LaunchAgent 通过 `npm run start` 保持服务存活，提醒时间仍由 Node scheduler 决定。

卸载：

```bash
npm run macos:uninstall-agent
```

### 12.2 日志

| 文件 | 内容 |
| --- | --- |
| `logs/app.log` | 启动、iLink 入站与成功出站。 |
| `logs/error.log` | 渠道、轮询和业务错误。 |
| `logs/reminder.log` | 因训练日条件跳过的提醒。 |
| `logs/launchagent.out.log` | LaunchAgent 标准输出。 |
| `logs/launchagent.err.log` | LaunchAgent 标准错误。 |

常用排查：

```bash
tail -f logs/app.log
tail -f logs/error.log
npm run channel:status
npm run doctor
```

### 12.3 备份与恢复

```bash
npm run db:backup
npm run db:export
node src/index.js db import exports/persona-fit-bot-YYYYMMDD-HHMMSS.json
node src/index.js db import exports/persona-fit-bot-YYYYMMDD-HHMMSS.json --yes
```

`db import` 不带 `--yes` 时仅预览；带 `--yes` 会替换当前业务表内容，应先备份。

### 12.4 从旧 GYM 导入

```bash
node src/index.js migrate gym --source ../GYM/gym_coach.db
node src/index.js migrate gym --source ../GYM/gym_coach.db --yes
```

第一条命令只读预览，第二条才写入。旧库只读取体重、餐食、训练和动作组；不会导入微信凭据、人格配置、日志或 LaunchAgent 文件。重复导入会产生重复记录，导入前应备份或使用临时数据库验证。

## 13. 测试策略

| 测试 | 覆盖内容 |
| --- | --- |
| `test:message` | 体重、文字餐食、训练/RPE 与写库。 |
| `test:incoming` | 文本、通用 payload、未配置图片的软失败。 |
| `test:vision` | 虚拟用户、Mock 图片、宏量营养、训练、四类提醒、iLink 图片字段提取。 |
| `test:reminder` | 四类提醒和重复提醒跳过。 |
| `test:smoke` | 配置、Console、Skill、导入导出、旧 GYM 迁移。 |
| `test:state` | 训练日、休息日、缺记录与晚间评分的状态感知。 |
| `test:llm` | 假 provider、数字保真与失败回退。 |

建议每次修改后执行：

```bash
npm run test:vision
npm run test:message
npm run test:reminder
npm run test:incoming
npm run test:smoke
```

真实微信测试与这些隔离测试分开：先用 `npm run channel:status` 确认渠道，再从微信发送一条文本并查 `logs/app.log`，最后使用 `npm run channel:test` 确认出站回执。

## 14. 故障排查

| 现象 | 检查顺序 | 常见处理 |
| --- | --- | --- |
| `Database not initialized` | `npm run init-db` | 初始化数据库，再执行 doctor。 |
| 配置缺失 | `npm run setup`、`npm run config:validate` | 生成或修正本地 JSON。 |
| 微信没有回复 | `npm run channel:status`、`logs/error.log` | 检查 adapter、凭据、命令路径或 iLink 上下文。 |
| iLink `channel:test` 回退 Console | 先从微信发一条文字 | iLink 需要上一条入站消息的 `context_token`。 |
| 同一天提醒重复 | 查询 `reminder_logs` | 先确认是否用了 `--force`；正常 scheduler 会去重。 |
| 图片只得到“未配置”回复 | 查看 `llm.food_vision` 与 `image_path` | 开发时使用 Mock；生产需实现真实 provider。 |
| iLink 图片不能分析 | 检查入站 payload 的 `image_path` | 当前 adapter 不下载远程媒体，需扩展渠道下载层。 |
| 测试影响真实数据或微信 | 检查是否使用 `npm run test:*` | 官方测试已经强制 Console 和 `tmp/` 数据库；不要手工改掉环境覆盖。 |
| 训练日提醒未发 | `npm run schedule:list`、检查 `training.days` | 星期值需为英文 `Monday` 至 `Sunday`。 |
| LaunchAgent 未运行 | `launchctl print ...`、查看 `logs/launchagent.err.log` | 检查 Node/npm 路径，重新安装 agent。 |

## 15. 推荐使用流程

1. 早晨发送体重，例如 `97.8`。
2. 午饭前发送简短文字，或在真实图片 adapter 完成后发送餐食照片。
3. 训练日查看训练卡，完成后发送动作和 RPE。
4. 晚上阅读自动汇总；缺失数据会标记为 missing，不会伪造。
5. 每周执行 `npm run db:backup` 或 `npm run db:export`。
6. 修改配置或升级代码后，先跑隔离测试，最后再做一次真实微信文字收发测试。

这个框架的重点是稳定、可替换和可审计：数据留在 SQLite，业务留在 Node.js Services，渠道和人格都可以替换。
