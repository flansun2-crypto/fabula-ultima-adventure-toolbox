# 网团模式 · 玩家牌桌契约（MVP v1，内部实现约定）

> 负责人：lead（`room-server.js`、`room-gm.js`、`app.js`、`index.html`、README、测试）。
> 玩家牌桌前端（`table.html`、`table.js`、`room.css`）由 table agent 负责；不要改其它文件。
> 本文件是实现约定，不是对外文档。服务端由 lead 实现，若接口有微调以 lead 最终实现为准。

## 运行方式

`node room-server.js` 启动后：
- GM 控制台：`http://localhost:8787/?gm=<GM_TOKEN>`（原 `index.html` + `room-gm.js` 自动进入网团模式）。
- 玩家牌桌：`/p/<ROOM_CODE>`，由服务端返回 `table.html`；`table.js` 从路径 `/p/<CODE>` 取房间码（兼容 `?room=CODE`）。
- API 与页面同源，路径前缀 `/api/`；玩家页面只能使用同源接口，无外部依赖。

## 玩家牌桌必须实现的行为

1. **进入/房间**：无 token 时显示「加入桌边」对话框：昵称（必填，1–16 字符）+ 认领英雄下拉（`state.heroes`，可选「先旁观」）。先 `GET /api/room?code=CODE` 获取 `state`、`players`；当 `state` 尚为 `null` 时也可旁观加入，但要显示“GM 尚未发牌”的等待态。若 `localStorage['fu-room-token:'+code]` 已有 token，则 `GET /api/room?code=CODE&token=...` 验证；`you` 为空/请求失败则清除 token 回到加入框。
2. **加入**：`POST /api/join` `{code,name,heroId}`（heroId 可为 null/空字符串）。成功保存 token 到 localStorage，并显示角色。昵称可重复；英雄被占用时服务端 409，UI 显示错误并允许换一个。
3. **实时连接**：`new EventSource('/api/events?code='+code+'&token='+token)`。连接成功/断开要有明显状态徽标（已连接/重连中/已断开）。监听：
   - `hello` → `{ok, room:{code,revision,updatedAt}, you:{id,name,heroId,heroName}|{gm:true}}`
   - `state` → 完整共享快照或 `null`；每次收到都重新渲染数据区（保留掷骰表单和输入值）。
   - `presence` → `{players:[{id,name,heroId,heroName,online}], gmOnline:boolean}`
   - `rolls` → 最近公开掷骰数组（连接时发送一次；用于初始化/校正）
   - `roll` → 一条新掷骰；插入列表顶部并按 `id` 去重
   - `removed` → 被移出房间；清 token、关连接、显示加入框并提示
   - EventSource `onerror` → 仅更新连接状态为「重连中」，不要清空已有数据；EventSource 会自动重连。
4. **我的角色**：页面顶部显示「玩家：昵称」「我的英雄：xxx/旁观」。可选但推荐：在角色区提供一个“更换我的英雄”下拉，调用 `POST /api/claim` `{token,heroId}`；409 要提示。角色被其他人认领时，用 presence 里的 `heroId` 显示“由 昵称 扮演”（多个可并列）；自己的角色明显标记“你”。不要在 UI 上因为被占用而禁止旁观。
5. **掷骰**（必须有，且只做普通双属性检定）：
   - 仅当 `state && state.heroes.length` 时可用。选择英雄（默认自己角色，否则第一位）、属性 A、属性 B（下拉来自该英雄 `attrs` 的 dice 值：DEX/INS/MIG/WLP，显示如“灵巧 d8”）、难度 DL（快捷 7/10/13/16 + 自定义输入 1–40；**可选**再加一个「自由」按钮表示不设 DL，本表支持）、修正值（整数，默认 0）。
   - 提交 `POST /api/roll` `{token, heroId, attrA, attrB, mod, dl}`（attrA/attrB 为 `dex/ins/mig/wlp`）；若页面提供「自由」模式，选自由时请求带 `free: true` 且不带 `dl`（或带任意 `dl`，服务端忽略）。按钮在 pending 时禁用，失败显示错误文本。成功的 `roll` 会出现在共享掷骰流；本地也给它做一个明显的“最近结果”卡片（来自 POST 响应的 `roll` 或 SSE 的 roll，避免重复显示）。
   - 不做攻击检定/伤害/资源改动；这些由 GM 在控制台处理。可在 UI 上说明“攻击和资源由 GM 结算”。
6. **退出**：玩家栏有「退出桌边」；确认后 `POST /api/leave` `{token}`，清 token 与本地角色，关闭 EventSource，回到加入框。不要自动把别人踢掉。
7. **房间失效**：`/api/room` 404 → 显示“房间不存在或已刷新，请向 GM 要新链接”，并停止重试；不要白屏。
8. **公开掷骰流**：把两条来源合并展示、按 `time` 倒序、按 `id` 去重、最多显示 30 条：
   - 服务端玩家掷骰：`{id,time,type:'check',title,result,tone,detail,actor:{id,name},heroId,free,dl}`（`free:true` 时 `dl:null`）
   - 快照 `state.history`（GM 的最近检定）：`{id,time,type,title,result,tone,detail}`（无 actor，可标「GM」）
   - `tone` ∈ `success|fail|crit|fumble|info|attack`，分别做颜色/徽标区分；显示时间 `HH:MM`。标题/结果/细节都直接展示，不自行改写规则文案。
9. **数据区渲染**（全部用 `textContent`/转义，防止玩家昵称/战役文本注入 HTML）：
   - 战役：`state.campaign.name`、`summary`；`state.campaign` 为 null 时用中性占位，不报错。
   - 当前冲突：`state.combat`（无则显示“牌桌平静/暂无冲突”）；`name`、`round`、`currentUnitId`、`result`、`units[]`、`log`。显示每单位 `name`、`roleLabel`、HP `hp/maxHp` 条、MP `mp/maxMp`（有则显示）、`guard`、倒下状态、状态标签（用 `statusLabels` 映射）、当前行动者高亮；如果自己是当前行动者且未结束，给明显提示“轮到你行动”。`result` 非空时显示结束横幅（如“冲突已结束”）。
   - 小队：每名英雄卡：`name`、`identity`、`theme`、`classes[{name,level}]`、`attrs`（骰值）、`state`（hp/mp/ip/fp）、`derived`（maxHp/maxMp/maxIp/crisis 等，可用于条和显示）；`bonds` 可选展示。若冲突中该英雄有对应单位，建议在角色卡上也显示战斗中的当前 HP（单位 `refId === hero.id`），避免与角色卡静态 值混淆；两者都给出时要标注清楚。
   - 战役资料：`clocks[]`（分段条 + `filled/segments`，`kind` 为 `danger`/`goal` 等做颜色区分，`note`）、`threads[]`（`status` open/closed 标签，“进行中/已了结”）、`npcs[]`（仅 `name` + `role`）、`sessions[]`（`no/title/date/summary`，可折叠展示）。空数组要有简短占位，不要留空框。
   - 等待 GM 状态：`state === null` 时显示“GM 还没把战役发到牌桌上，稍等片刻”，仍保留已加入的玩家栏与连接状态。
10. **公开掷骰结果**：每条掷骰展示 `title`、`result`、`detail`、`tone`、时间、actor 名（如有）；大成功/大失败要有特别醒目的样式，但不夸张到刺眼。
11. **移动端**：360px 宽无横向滚动；触控目标足够大；窄屏单列堆叠。1440px 桌面用两栏（主内容 + 右侧掷骰/掷骰流）或类似合理布局，美观、留白充足。字体/色彩/卡片的质感与现有工具箱一致（先读 `D:\write\Fu工具箱\冒险工具箱\styles.css` 的变量、`styles.css` 顶部字体与配色，再看 `screenshots/` 或 `_qa/shots/page-*.png` 找感觉）。不引入外部字体/图片/CDN；可用内联 SVG 或 CSS 装饰。可链接 `/styles.css` 获取基础 reset/变量/字体，但 `room.css` 必须自洽（不要依赖 app.js 才有的 DOM）。
12. **可访问性**：真实 `<button>`、`<label for>`、输入有名称；加入框有焦点管理；连接状态不只靠颜色（要有文字）。

## HTTP API

统一错误格式：非 2xx 时 `{"ok":false,"error":"中文说明"}`。所有 POST 为 `Content-Type: application/json`，返回 JSON。
`code` 无效 → 404；token 无效 → 403/404；其余按各接口。

### GET `/api/room?code=CODE[&token=PLAYER_TOKEN]`
```json
{
  "ok": true,
  "room": { "code": "ABC123", "revision": 3, "startedAt": 1797400000000, "updatedAt": 1797400001000 },
  "state": null,
  "players": [{ "id": "p-...", "name": "小明", "heroId": "hero-camila", "heroName": "卡米拉", "online": true }],
  "rolls": [ /* 新→旧，最多 60 条，格式见下 */ ],
  "you": { "id": "p-...", "name": "小明", "heroId": "hero-camila", "heroName": "卡米拉" }
}
```
`token` 省略或无效时 `you` 为 `null`（但房间数据仍返回，方便加入框读取英雄列表）。玩家页只需要 `state`、`players`、`rolls`、`you`、`room`。

### POST `/api/join` → `{ok:true, token, player}`
请求 `{code, name, heroId?}`。昵称 trim 后 1–16 字；`heroId` 空/省略=旁观。英雄需存在于当前 `state.heroes`（`state` 为 null 时忽略非法 heroId 还是 400？——此时应传 null；若传了不存在英雄返回 400）。已被其他玩家占用 → 409。返回的 `player` 同 `you` 格式，`token` 是玩家令牌（此后所有请求/SSE 使用）。

### POST `/api/claim` → `{ok:true, player}`
请求 `{token, heroId}`（`heroId` 为 null/空=取消认领）。校验同 join；409 已被其他玩家占用。

### POST `/api/leave` → `{ok:true}`
请求 `{token}`；服务端移除该玩家并关闭其 SSE（尽量先发 `removed` 事件）。

### POST `/api/roll` → `{ok:true, roll}`
请求 `{token, heroId, attrA, attrB, mod, dl, free?}`；`attrA/attrB` ∈ `dex|ins|mig|wlp`；服务端从最新快照的 `heroes` 中找对应 `attrs` 作为骰面（必须是 d6/d8/d10/d12；无效 → 400）；`mod` 整数（-20..30，服务端钳制或拒绝）；`dl` 整数 1..40。`free: true`（严格布尔）表示**自由检定**：不设 DL，`dl` 可省略或忽略，服务端不校验 DL，但仍校验 `mod` 与骰面。`state` 为 null 或找不到英雄 → 409/400。
返回的 `roll` 同时会广播给房间内所有人：
```json
{
  "id": "roll-...", "time": 1797400001000, "type": "check",
  "title": "卡米拉 · 灵巧 + 洞察",
  "result": "17 对 DL 10 · 成功",
  "tone": "success",
  "detail": "DEX d8(8) + INS d10(9) +0",
  "actor": { "id": "p-...", "name": "小明" },
  "heroId": "hero-camila"
}
```
`tone`: 大成功 `crit`、大失败 `fumble`、成功 `success`、失败 `fail`、自由检定（非大成功/大失败）`info`；`result` 末尾会带“大成功/大失败/成功/失败”。自由检定时 `free: true`、`dl: null`，`result` 为 `自由检定 · 总计 N`（大成功 / 大失败时追加 ` · 大成功` / ` · 大失败`）。服务端是权威掷骰方。

### SSE `GET /api/events?code=CODE&token=PLAYER_TOKEN_OR_GM_TOKEN`
`text/event-stream`；连接立即依次收到 `hello`、`state`、`presence`、`rolls`、`chat`、`stage`，随后是 `hero`（仅玩家，本人认领的私有角色卡）与 `requests`（历史：玩家为本人、GM 为全部）；之后有变化时收到对应事件：
- `event: hello` → `data: {ok:true, room:{code,revision,updatedAt}, you:{...}}`（GM 连接时 `you:{gm:true}`）
- `event: state` → `data: <完整共享快照或 null>`
- `event: presence` → `data: {"players":[...],"gmOnline":true|false}`（玩家为服务端已知的全部玩家，online 表示有 SSE 连接）
- `event: rolls` → `data: [roll,...]`（连接初始）
- `event: roll` → `data: roll`（新掷骰）
- `event: chat` → `data: {history:true, messages:[...]}`（初始历史）或 `{message}`（新消息）；`chat-remove` → `{id}`；`chat-clear` → `{}`。初始历史与新消息均按连接者可见范围过滤：GM 收全部，玩家只收普通消息与本人发出 / 发给本人的悄悄话（见下文悄悄话小节）
- `event: stage` → `data: stagePublic`（见下）；初始连接与舞台变化时发送
- `event: hero` → `data: {heroId, heroName, sheet|null}`（仅发给认领该英雄的玩家本人；换认领、英雄移出快照或 GM 更新角色卡时重发）
- `event: requests` → `data: {history:true, requests:[...]}`（初始历史；玩家只含本人的近 20 条，GM 为全部）；`event: request` → `{request}`（新增、撤回、批准、拒绝、系统取消时推送给当事人与 GM）
- `event: removed` → `data: {}`（仅被 leave 的玩家连接上可能收到；随后服务端关闭连接）
EventSource 自带断线重连；服务端会发 keepalive 注释。玩家页只需要处理这些事件；`GM` 专用事件不会出现。

### 供 GM 端使用的接口（玩家页不需要）
- `POST /api/gm/state?token=GM_TOKEN` `{state: <共享快照>}` → `{ok:true, revision}`，服务端用该快照覆盖房间状态并广播 `state`。
- `POST /api/gm/state` 现在还可带 `heroSheets`（`{heroId: sheet}`，只保留 `state.heroes` 里存在的英雄；`sheet.id` 不符则丢弃）。服务端保存清理后的私有角色卡，只按认领关系通过 `hero` 事件推送给玩家本人，不广播、不放进公共 `state`；`state` 中英雄消失或玩家更换认领时会取消相应的待处理申请。
- `GET /api/gm/info?token=GM_TOKEN` → `{ok:true, code, revision, playersOnline, invites:{lan:[...], public:null|url}}`。

### 冒险酒馆（第十轮补充，2026-12-17）

- 存储：`room.chat` 按时间倒序，最多 `CHAT_MAX = 200` 条；关团即清空，不落盘。
- 消息结构：`{id, time, kind, text, name, playerId, playerName, heroId?, heroName?, toPlayerId?, toPlayerName?, toHeroId?, toHeroName?, roll?}`；`kind` 为 `ic` / `ooc` / `gm` / `npc` / `system` / `roll` / `whisper`（`roll` 仅由服务端写入；`whisper` 见下节）。`name` 为显示名；`time` 为毫秒时间戳。
- `GET /api/chat?code=CODE&token=PLAYER_OR_GM_TOKEN` → `{ok:true, messages:[...]}`（最新在前；按 token 过滤可见范围，GM 为全部）。
- `POST /api/chat`：
  - 玩家：`{token, kind:'ic'|'ooc', text}`；`ic` 必须已认领英雄（否则 409），显示英雄名 + 玩家名；`ooc` 显示玩家名。玩家也可以用 `kind:'whisper'`（`{token, kind:'whisper', text}`，只发给 GM，详见下节）。
  - GM：`POST /api/chat?token=GM_TOKEN` `{kind:'gm'|'npc'|'system', text, name?}`；`npc` 必须给 1–40 字的名字；`gm` 无需名字。GM 也可以用 `kind:'whisper'` + `to`（玩家 id）发悄悄话。
  - 玩家不能发 `gm` / `npc` / `system` / `roll`，GM 不能发 `ic` / `ooc`（403）；`text` trim 后 1–2000 字（400）；`kind` 省略时默认：GM 为 `gm`、玩家有英雄为 `ic`、否则 `ooc`。
  - 成功广播 `event: chat` → `{message}`（普通消息；悄悄话定向发送），并返回 `{ok:true, message}`。
- `DELETE /api/chat?token=GM_TOKEN` → 清空并广播 `event: chat-clear` `{}`。
- `DELETE /api/chat/<id>?token=GM_TOKEN` → 删除单条（404 若已不存在）；普通消息广播 `event: chat-remove` `{id}`，悄悄话只发给可见该消息的连接。
- SSE 初始事件在 `rolls` 后增加 `event: chat` → `{history:true, messages:[...]}`；新消息为 `event: chat` → `{message}`。初始历史与后续 `chat` / `chat-remove` 事件都按连接者是否可见过滤。
- `POST /api/roll` 成功后除 `roll` 外还会写入一条 `kind:'roll'` 的聊天消息（`name:'公开检定'`，`text` 为标题 — 结果，附完整 `roll` 对象）。
- GM 发送 `npc` 对白时，若 `room.stage.activeNpc` 不同，会同步改为该 NPC 并广播 `stage`。

### 冒险酒馆舞台（第十一轮补充，2026-12-17）

- 存储：`room.assets`（id → `{id, mime, size, data, kind, heroId, npcName, title, caption, createdAt}`）与 `room.stage`（单个背景、单个 CG、当前 NPC、英雄立绘表 `portraits[heroId]`、NPC 立绘表 `npcPortraits[name]`）；全部只在内存中，关团清空。未引用图片在每次舞台变更后立即删除。
- 限制：`STAGE_KINDS = ['portrait','background','cg','npc']`；单张 ≤ `STAGE_IMAGE_MAX = 1.5 MB`；每房间图片总计 ≤ `STAGE_TOTAL_MAX = 24 MB`；CG 标题 ≤ 60 字、说明 ≤ 200 字；NPC 名 ≤ 40 字。只接受 PNG / JPEG / WebP（按文件签名识别）。
- `stagePublic` 形状：
  ```json
  {
    "background": "/api/asset/asset-...?code=CODE" | null,
    "cg": { "url": "/api/asset/asset-...?code=CODE", "title": "", "caption": "" } | null,
    "activeNpc": "酒保老葛" | null,
    "portraits": { "hero-camila": "/api/asset/..." },
    "npcPortraits": { "酒保老葛": "/api/asset/..." },
    "updatedAt": 1797400000000
  }
  ```
  `GET /api/room` 也包含同样的 `stage` 字段；SSE 初始连接会发送 `event: stage`。
- `POST /api/asset?code=CODE&token=TOKEN_OR_GM_TOKEN&kind=KIND`：
  - 请求体为图片原始二进制（`Content-Type` 不强制），单张上传上限按 `STAGE_BODY_MAX` 缓冲后再判断 1.5 MB。
  - `background` / `cg` / `npc` 只有 GM 可上传；`portrait` 玩家只能传自己认领英雄的（可省略 `heroId`，服务端用玩家当前英雄；传了别人的 `heroId` 返回 403；未认领返回 409）。GM 传 `portrait` 必须带 `heroId` 且该英雄在当前 `room.state.heroes` 中。
  - `kind=portrait` 成功即替换该英雄立绘；`kind=background` / `cg` 成功即替换当前背景 / CG；`kind=npc` 用 `name`（或 `npcName`）指定 NPC 并替换其立绘，但不会自动设置 `activeNpc`。
  - `kind=cg` 可在 query 里带 `title`、`caption`。
  - 成功返回 `{ok:true, asset:{id,kind,mime,size,url}, stage: stagePublic()}`，并广播 `stage`。
  - 错误：格式 / 用途 / 名字 / 标题长度 400；权限 403；未认领英雄 / 未找到英雄 409 / 400（具体见服务端）；单张或总量超限 413。
- `GET|HEAD /api/asset/<id>?code=CODE`：返回图片二进制（`Content-Type` 为上传时识别类型，`Cache-Control: private, max-age=600`，`X-Content-Type-Options: nosniff`）；`code` 必须匹配房间码；不存在或已被替换清理时 404。
- `POST /api/gm/stage?token=GM_TOKEN`：`{activeNpc?, removeHeroPortrait?, removeNpcPortrait?, removeBackground?, removeCg?, clear?}`；`clear` 为 `'scene'`（清背景、CG 与当前 NPC）或 `'all'`（再清空两张立绘表）；至少改一项，否则 400；成功返回 `{ok:true, stage}` 并广播 `stage`。移除 NPC 立绘时若它正是 `activeNpc`，会同时把 `activeNpc` 置空。
- `POST /api/gm/state` 更新共享快照后，会清理已不存在英雄的立绘；有变化时广播 `stage`。
- 玩家端读取舞台的地址不带 token（只带房间码）；图片 URL 中的房间码与本房间一致即可访问，因此不要把房间码当成私密凭证。

### 我的英雄与资源申请（第十三轮补充，2026-12-18）

- 存储：`room.heroSheets`（`heroId` → 完整规范化英雄，由 GM 的 `/api/gm/state` 提供并校验英雄存在，服务端不做内容裁剪；`notes` 由 GM 端清空后提交）；`room.requests` 按时间倒序，最多 `REQUEST_MAX = 120` 条，关团清空。
- 申请结构：`{id, at, playerId, playerName, heroId, heroName, field, delta, note, before, after, status, resolvedAt, resolvedBy, resolveNote}`；`field ∈ hp|mp|ip|fp`，`delta` 为非零整数（±1–99），`note ≤ 160` 字（控制字符会被压成空格）。`before` 取即时值：若英雄正在冲突中且存在对应单位，取冲突单位的值，否则取快照 `hero.state`；`after = before + delta`（仅向玩家展示，不自动夹取）。
- `status`：`pending` → `approved` / `rejected` / `cancelled`；`resolvedBy` 为 `gm` / `player` / `system`；系统会在玩家离开、更换/取消认领、英雄被移出快照时取消待处理申请。
- `GET /api/room?code=CODE&token=PLAYER_TOKEN` 额外返回：`hero: {heroId, heroName, sheet}|null`（仅本人认领的英雄；未认领为 `null`）与 `requests`（本人最近 20 条）。GM token 调用时 `hero` 为 `null`、`requests` 为全部申请；匿名调用时两者为空。
- `GET /api/gm/info?token=GM_TOKEN` 额外返回 `requests`（全部、新的在前）。
- `POST /api/request` `{token, field, delta, note?}`：必须已认领英雄且英雄仍在快照中（409）；字段 / 增量 / 长度不合法返回 400；每人待处理最多 3 条、全房待处理最多 30 条，超限 409。成功后广播 `request` 给本人与 GM，并返回 `{ok:true, request}`。
- `POST /api/request/cancel` `{token, id}`：只能撤回本人且仍为 `pending` 的申请；不存在 404、已处理 409；成功后推送 `request`。
- `POST /api/gm/request?token=GM_TOKEN` `{id, action:'approve'|'reject', note?}`：只处理 `pending` 申请（404 / 409）；批准前再次确认英雄仍在快照中且玩家仍认领该英雄（409）；`note` 最多 160 字，缺省为「GM 已确认。」/「GM 没有同意这次调整。」。**服务端只改申请状态，不改共享数值**；数值由 GM 本地规则引擎在批准后应用并走既有的 `/api/gm/state` 同步。
- 待处理上限常量：`REQUEST_PENDING_PER_PLAYER = 3`、`REQUEST_PENDING_ROOM = 30`、`REQUEST_DELTA_MAX = 99`、`REQUEST_NOTE_MAX = 160`。

### 酒馆悄悄话（第十四轮补充，2026-12-18）

- 消息仍存于 `room.chat`（共享 200 条上限，关团清空），`kind` 为 `whisper`。GM 的 `GET /api/chat` 与 SSE 能看到全部消息；玩家只能看到普通消息与「本人发出或发给本人」的悄悄话；其他玩家的悄悄话不会出现在该玩家的 `GET /api/chat` 响应、SSE 初始 `chat` 历史或后续 `chat` 事件中。
- `POST /api/chat` 的 `kind:'whisper'`：
  - 玩家：`{token, kind:'whisper', text}`；服务端忽略客户端传来的 `to`，固定 `toPlayerId:'gm'`；记录发件人的 `playerId`、`playerName`、`heroId`、`heroName`，显示名 `name` 为英雄名或玩家名（未认领英雄时为玩家名）。
  - GM：`POST /api/chat?token=GM_TOKEN` `{kind:'whisper', to: PLAYER_ID, text}`；`to` 必须是房间内存在的玩家（在线或暂时离线都可以，离开座位后不再存在），否则 400「请选择一位在线的玩家。」；记录 `toPlayerId`、`toPlayerName`、`toHeroId`、`toHeroName`，发件人固定为 GM。
  - 文本限制与普通聊天相同（trim 后 1–2000 字）。成功后只向 GM 的 SSE 连接以及发件人、收件人玩家的 SSE 连接发送 `event: chat` → `{message}`（同一连接不重复），不广播给其他人；HTTP 响应仍为 `{ok:true, message}`。
- 删除：`DELETE /api/chat/<id>` 仅 GM 可用；普通消息广播 `chat-remove`，悄悄话只向 GM 与发件人、收件人发送 `chat-remove` `{id}`。`DELETE /api/chat` 清空全部消息（含悄悄话）并广播 `chat-clear`。
- 悄悄话不进入舞台气泡（`latestGmStageMessages` 只取 `ic` / `gm` / `npc`）、不触发当前 NPC 切换，也不影响公开检定；摘录 / 复制记录中会标出「悄悄话」与收件人。
- 上限与校验沿用 `CHAT_MAX = 200`、`CHAT_TEXT_MAX = 2000` 与 `CHAT_KINDS`。

## 共享快照（`room.state`）结构

由 GM 控制台构造并只发送下列字段（GM 私有内容：NPC note、英雄 notes、完整战役 threads 之外的其它数据不发送）。玩家页必须对缺失字段/空值健壮。

```json
{
  "app": "最终物语 · 冒险工具箱",
  "syncedAt": 1797400000000,
  "campaign": {
    "name": "星落之岛",
    "summary": "……",
    "clocks": [{ "name": "白吼的暴走", "segments": 8, "filled": 3, "kind": "danger", "note": "……" }],
    "threads": [{ "name": "白吼之谜", "detail": "……", "status": "open" }],
    "npcs": [{ "name": "玛尔塔村长", "role": "星落村村长" }],
    "sessions": [{ "no": 1, "title": "抵达星落村", "date": "2026-12-08", "summary": "……" }]
  },
  "heroes": [{
    "id": "hero-camila", "name": "卡米拉", "identity": "……", "origin": "……", "theme": "希望",
    "attrs": { "dex": 8, "ins": 10, "mig": 6, "wlp": 8 },
    "classes": [{ "name": "武器大师", "level": 3 }, { "name": "吟唱者", "level": 2 }],
    "state": { "hp": 40, "mp": 50, "ip": 6, "fp": 3 },
    "derived": { "level": 5, "maxHp": 40, "maxMp": 50, "maxIp": 6, "crisis": 20, "pdef": 11, "mdef": 13, "init": -1 },
    "bonds": [{ "name": "罗伯特·晨星", "emotions": ["忠诚", "喜爱"] }]
  }],
  "combat": {
    "name": "林间伏击", "round": 1, "currentUnitId": "hu-hero-camila", "currentSide": "hero",
    "firstSide": "hero", "result": null,
    "units": [{
      "id": "hu-hero-camila", "kind": "hero", "side": "hero", "refId": "hero-camila",
      "name": "卡米拉", "roleLabel": "英雄", "level": 5,
      "maxHp": 40, "maxMp": 50, "maxIp": 6, "hp": 40, "mp": 50, "ip": 6, "fp": 3,
      "pdef": 11, "mdef": 13, "init": -1, "guard": false, "alive": true,
      "statuses": ["dazed"]
    }],
    "log": [{ "id": "log-...", "time": 1797400000000, "text": "轮到 卡米拉 行动", "tone": "turn" }]
  },
  "history": [{ "id": "roll-...", "time": 1797400000000, "type": "check", "title": "灵巧 + 洞察", "result": "15 对 DL 10 · 成功", "tone": "success", "detail": "DEX d8(8) + INS d10(6) +1" }],
  "statusLabels": { "dazed": "眩晕", "angry": "愤怒", "poisoned": "中毒", "shaken": "动摇", "slow": "缓慢", "weak": "虚弱" }
}
```
- 冲突 `units` 的 `statuses` 是 id 数组；`statusLabels` 为 id→中文名。`kind`（单位）为 `hero`/`foe`；`side` 为 `hero`/`foe`；`refId`（英雄单位）等于英雄 `id`。`combat.currentUnitId` 指向当前行动单位；`combat.result` 为 null 或 `'victory'`/`'defeat'`/`'ended'` 之一。
- `history` 是 GM 控制台最近的公开检定记录（`type`、`tone` 同掷骰流）；最多 30 条，新在前。
- `combat.log` 为 新→旧，最多 20 条；`tone` 可能为 `info`/`turn`/`round`/`damage`/`heal`/`crit`/`fumble` 等，玩家页可直接展示 `text` 或按 tone 着色。
- `sessions` 是团记（公开）；`npcs` 只有姓名/身份，不含 GM 备注；`heroes` 不含 notes；`threads` 是 GM 控制台当前全部线索（公开给玩家）。

## 风格与实现约束（玩家牌桌）
- 纯静态前端，vanilla JS；可用 `styles.css`（只读，不要修改）+ `room.css`；不引入外部依赖/CDN/远程字体。
- 目标：与现有工具箱同为“羊皮纸 + 深林绿 + 古金”的质感；主标题用衬线字体；卡片圆角、细边框；足够留白；不能像后台管理页那样干瘪。
- 所有动态文本必须转义（不要直接 innerHTML 拼未转义值）。可使用 DOM API 或 `esc()`。
- 不把 token 放进 URL（SSE 的 token 是 query 不可避免；页面地址不要拼 token）；不要把 `you` 数据写进公开 DOM 之外的地方。
- 代码不加分析向注释；保持文件可读；用中文界面文案。
- 不修改 `index.html`、`app.js`、`room-server.js`、`room-gm.js`、`room-gm.css`、README、`_qa/lib.js`、其它 QA 脚本/截图。
- 允许在 `_qa/agent-table/` 下放临时 mock/test 文件；最终交付前可删掉临时目录。若 lead 的 `room-server.js` 已可用，优先用真实服务测试；否则用临时 mock。测试至少覆盖：没有 token 的加入框、加入成功、状态渲染、玩家掷骰、断线重连状态、房间 404、移动端无横向溢出。
- 交付时向 lead 报告：文件、已测试项与结果、未完成/偏离契约之处、截图路径（如有）。
