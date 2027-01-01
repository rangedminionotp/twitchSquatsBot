# The Great Debt Rollover · 本地交付与上线手册

## 范围和时间

- 本地基线为 `aaf50357`。改动前已创建备份分支 `backup/pre-new-year-2027-aaf50357`。旧开发目录和已归档的 Guest / Play 分支保持原状。
- 唯一活动 `new_year_debt_2027` 绑定 Twitch ID `124351362`。开发时只读核对了本机既有 cloud.sqlite3、迁移前备份里的主播记录，以及频道所有者 ID。生产库尚未访问。运行时还必须同时匹配登录名 nannersowo 和主播标识 has_credentials=1。找不到、改名或记录不符会记录 unverified 并停止，绝不回退至其他频道。
- 触发时间为 2027 年 1 月 1 日美西零点，ZoneInfo 使用 America/Los_Angeles，UTC 为当天 08:00。没有年度重复规则。仅允许在美西 1 月 1 日当天自动补结算，之后未处理的记录进入 pending_review。
- 现有 SQLite activity_ledger 包含业务事件时间，不能一概视为写入时间。提前布防后，触发器在同一笔余额写入中以 SQLite UTC 语句时间维护截止线前的余额。写入事务回滚时快照也回滚。并发边界按数据库修改 owed 的时刻归属，不按 Twitch 投递时间。停机前已布防且数据库完整时，恢复后即使先收到新事件也能使用冻结值。主机和数据库时钟应准确。
- 若首次启动已过零点、触发器丢失或定义不符、余额不可用、加罚超过项目的十亿上限，保留 pending_review 及原因，禁止自动重试处罚。零余额永久 skipped。不要手工删除或重置结算记录。

## 数据与投递

`seasonal_events` 主键为活动 ID 和主播 ID，记录布防、零点余额、结算状态、时间、原因、唯一历史行、独立动画 ID 和首次领取时间。`seasonal_audience` 按活动、主播和随机页面实例 ID 记录短期在线状态与领取标记。两表随账号删除级联清理。只在布防时安装 `seasonal_checkpoint` 触发器。关闭开关后无结算线程和素材投递，已布防的快照仍会在截止前随该账号的余额写入更新。

结算使用 BEGIN IMMEDIATE 串行化并发写入。一次事务完成身份及状态复核、读取快照、对当前余额加 1000、写 activity_ledger 和持久化动画。异常整体回滚，提交后才通知控制台与 Overlay。延迟结算按实际执行时间记账。历史使用独立类型 new_year_penalty 和 Exerfries / System 来源，在账本中沿用余额调整类别。没有向 event_receipts、打赏或支持者表插入事件。公开 Activity 沿用频道分享开关，只展示系统行和变化量，影响净变化，不计入 Added、人数或排名。

已有 Browser Source URL 不变。提前刷新一次加载新前端。SSE 和降级轮询共享同一个文档 ID。零点前最后 20 秒登记，最后 12 秒内有心跳算在线。在线实例各可领取一次，离线时首个恢复的实例可以在零点后不足 600 秒时补领一次。若有旧心跳，给在线来源优先领取的时间。刷新后新文档无法重播已领取事件。数据库在发包前标记领取，因此网络恰好中断或播放器失败可能漏播，绝不重新记账。媒体下载地址有随机标识，领取后最多开放至 00:10:30，留出解码时间。

沿用现有播放器、全局 Alert sounds 与订阅音量。允许正在播放的动画自然结束，跨年动画排到下一位，其他队列保留。只播 Midnight.webm 一次，媒体自带音轨。浏览器不允许有声自动播放时尝试静音播放。素材原件 852,559 字节，仍受大文件和流量预算保护。加载失败时显示 3 秒文字后恢复。没有改动任何保护阈值。

## 本机演练

从该工作树根目录使用已有 Python 云端依赖及前端依赖运行以下命令。

```powershell
npm.cmd --prefix frontend run build
python -B tests/manual/rollover/preview.py
```

打开 http://127.0.0.1:18127/ ，设置余额和试听音量，点击 Simulate New Year Countdown。每次使用新建的测试频道，同一时刻只演练一次。结果区可打开实际 History 和 Public Activity 页面。服务限制为回环地址，临时 SQLite、随机加密密钥和本地登录，无外部平台 worker。演练代码在 tests/manual 下，生产 Dockerfile 不复制。预览只提供相关只读入口及模拟操作，其他后台写操作被禁止。

## 正式部署与紧急关闭

1. 等待明确授权。在 Render 对应服务核对实际实例、磁盘、流量余量、外部停服任务和 UTC 时间。备份 SQLite 并验证可恢复。用只读连接在生产库执行下列查询，必须返回一行且匹配 ID、登录名与主播标记。

```sql
SELECT id,login,has_credentials FROM users
WHERE id='124351362' AND lower(login)='nannersowo' AND has_credentials=1;
```

2. 将审核过的改动发布到配置的部署分支，在 Render 手动部署并给该服务设置 `CLOUD_NEW_YEAR_DEBT_2027=1`。必须在美西零点之前完成，预留启动时间。开关缺省为关。确认日志出现 new_year_debt_2027: armed，核对以下查询。只查状态，无需触发任何真实动作。提前刷新 Streamlabs Browser Source 并保持连接。确认声音输出及音量。

```sql
SELECT event_id,user_id,status,datetime(due,'unixepoch'),midnight_owed,
       datetime(settled,'unixepoch'),reason,ledger_seq,claimed IS NOT NULL AS claimed
FROM seasonal_events WHERE event_id='new_year_debt_2027' AND user_id='124351362';
```

3. render.yaml 配置单实例和持久盘，启动脚本也要求挂载 /var/data。Render [持久盘](https://render.com/docs/disks)要求付费服务。[免费服务](https://render.com/docs/free)可能在空闲 15 分钟后休眠。当前控制台实例状态、实际套餐及停服任务未在线验证。事件线程独立于 Twitch 和站内流量维护模式，Render 暂停、宕机、磁盘故障或切换实例时无法保证准点。不要为活动关闭现有防超支策略。
4. 紧急关闭时设开关为 0 并应用重启，确认旧进程已停止。若需要立刻阻断，应先暂停该服务并注意所有频道会断线。已提交的结算不会随代码回滚撤销。先查状态，保留幂等记录。如需纠错，仅在另行授权并核对账本后做补偿调整，不能把旧余额直接写回，也不要用旧库覆盖之后的真实事件。
5. 如需回滚代码，使用备份分支或 aaf50357 重建并部署旧版。保留新增表与记录，旧版将这条历史识别为余额调整。还原旧数据库可能丢失幂等记录，恢复前必须保持开关关闭并人工核对。

## 文件清单

- 云端代码以 `squat_capture/cloud/` 为根目录。调度与结算在 `rewards/settlement/seasonal.py`，配置、服务组装、表结构和事务入口分别在 `settings.py`、`server.py`、`storage/schema.py` 和 `store.py`。
- 报表和通知使用 `accounts/account_repository.py`、`reports/activity/` 的 `activity.py` 与 `activity_queries.py`，以及 `reports/leaderboard/` 的 `board_activity.py` 与 `leaderboard_repository.py`。
- 传输使用 `overlay/live/overlay_stream.py`、`web/routes/read_routes.py` 和 `web/routes/asset_routes.py`。
- History 的记录与核对分别在 `frontend/src/console/history/feed/` 和 `frontend/src/console/history/checks/`。排行榜 Activity 在 `frontend/src/console/leaderboard/activity/`。
- 直播事件由 `frontend/src/overlay/feed/` 接收，播放队列使用 `frontend/src/shared/overlay/daydream.js`。跨年动画由 `frontend/src/overlay/effects/OverlayAlert.jsx` 分发给 `players/SeasonalClip.jsx`。原始素材与样式在 static/cloud/Midnight.webm、static/cloud/cloud-overlay.css。
- 测试在 tests/python/test_seasonal.py、frontend/tests/seasonal.test.js 和 tests/browser/rollover.py。本地预览在 tests/manual/rollover/ 下的 preview.py、index.html、demo.css、demo.js。本文档为 docs/new-year-2027.md。

## 本地验收记录

- Python 全量复跑 432 项中 431 通过、1 跳过，含新增的 15 个跨年测试。此前一次摄像头信令用例遇到 Windows 本地连接中断，单独复跑三次和最终整套都通过。未改动原有断言。
- 前端 168 项通过（含 2 个新增用例），10 组现有 JavaScript 脚本测试通过，Vite 生产构建通过。未构建 Render 镜像。
- 新增的 tests/browser/rollover.py 在本机 Chrome 通过，测试了倒计时、零余额、1070 到 2070、双路 SSE、重载、结束清理、静音、媒体加载失败、History 和 Activity。核对宽度 1440、1024、720、390 像素。素材与 ZIP 原件 SHA-256 一致，浏览器解码 1024 × 576、11.508 秒，检测到完全透明与不透明像素、音轨非静音、播放器音量 35%。未连接真实 Streamlabs 或验证扬声器实际输出。
- tests/browser/studio.py 完整通过，覆盖 15 款试听、绑定和队列切换、静音、Channel Points、Donations、双 Overlay、History 和排行榜刷新、Reward rules 保存失败与重试。
- 本次仅使用隔离数据库测试结算。已验证其他频道、观众排名和独立账本不变。当前部署基线未包含此前归档的新版 Play 及 Revenge Mode，独立钱包用隔离测试表验证，未运行归档分支的双端流程。
