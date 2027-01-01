# Exerfries 架构债与硬编码清单

审查基线为 `715db081`。重点检查云端打赏、Overlay Studio、事件记录和控制台，另抽查本地服务及 Windows 助手。下表按对用户的影响排序。风险项代表有多处逻辑可能发生偏差，不能据此认定已经发生错账。

## 本轮已处理

| 问题 | 改动 | 回归检查 |
| --- | --- | --- |
| Studio 可以建出无法保存的规则 | [limits.json](../static/cloud/studio/limits.json) 统一图层、槽位、规则、档位、名称及阈值限制。规则用尽时同时禁用继承规则的新增入口。槽位用尽时仍允许独立事件。 | [前端边界测试](../frontend/tests/studioV2.test.js) 和 [服务端校验](../tests/python/test_cloud_studio_v2.py) |
| 模拟器、匹配器和手动试播各自判断打赏类型 | [triggers.json](../static/cloud/studio/triggers.json) 声明金额精度类型、输入文案和奖励来源。[本地估算](../frontend/src/studio/preview/previewReward.js) 与 [手动试播](../squat_capture/cloud/overlay/studio/overlay_previews.py) 读取同一份定义。真实事件只显示结算值。 | 用额外的测试来源验证小数、货币、Bonus、限额和仅积分模式。手动试播验证配置保持不变。 |
| 连接管理和存储耦合，一个配置错误可打断整轮检查 | [连接管理](../squat_capture/cloud/integrations/donations/donation_workers.py) 独立按频道和来源重试。启动失败的连接不缓存。日志只记失败数量，整批读取失败时保留原连接，已变更的配置则停用旧连接再重试。入账时核对凭据状态与版本。 | [打赏测试](../tests/python/test_cloud_donations.py) 覆盖部分失败、恢复、清理、旧版本拒收和日志脱敏。 |

本轮不改表结构、已保存模板版本、真实结算公式和同步开关。Python 内部调用方从 `donation_workers` 导入 `DonationWorkers` 和 `TenantSupport`，从 `donations` 导入 `Donations`。

## P1 处理结果

- **金额结算**。[settle_tip](../squat_capture/cloud/rewards/rules/debt_rules.py) 计算原始次数、单笔和当日限制、实际基础以及奖励。先保留基础，再分配剩余额度给奖励。[打赏存储](../squat_capture/cloud/integrations/donations/donations.py) 在写事务内读取已用额度并保存收据。[Activity](../squat_capture/cloud/reports/activity/activity_records.py) 只记录结算结果与公开规则字段，不接收打赏密钥。Bits 和赠订的奖励也由结算层提供。旧账缺少明细时仍保留只读兼容解析。
- **事件处理**。[事件策略](../squat_capture/cloud/rewards/settlement/event_settlement.py) 不依赖数据库，确定是否计入兑换次数、查找配对订阅、推进批次。[事件存储](../squat_capture/cloud/rewards/settlement/event_repository.py) 协调鉴权、频道内去重、动画路由、查询与写入。先分辨纯动画和独立挑战，再处理限额、配对和批次。被限额或已配对的通知不能推进批次，已接受的未满批兑换仍消耗额度。活动、进度、贡献和欠单在同一事务内提交。
- **打赏连接**。每轮一次查询，读取有凭据且配置过的频道与来源。用原有加密内容识别版本，包含禁用项，只解密新建、改变或上次失败的配置。状态读锁仅保护连接表和失败列表。取数、解密、启动和关闭都在状态读锁之外。批量读取仍随已保存配置数增长。
- **边界测试**。[依赖约束](../tests/python/test_cloud_boundaries.py) 防止结算策略访问数据库或连接管理回到存储层。[事件测试](../tests/python/test_cloud_events.py) 覆盖超额回滚和重复投递。[结算测试](../tests/python/test_cloud_debt_rules.py) 检查小数、叠加限额、配对与累计。打赏测试验证并发入账、停用、换令牌、配置读取失败和状态读取不阻塞。

本机临时 SQLite 样本包含 100 个有凭据的频道，20 份打赏配置，其中 10 份启用。替换真实网络连接后，在每轮检查期间统计 SELECT 和解密调用次数。旧版每轮有 200 次配置查询，另需查询频道列表。新版首轮 1 次查询、20 次解密，后续无变化时每轮 1 次查询、0 次解密。该对比只衡量配置刷新，不代表线上吞吐量。

## P2 处理结果

- **云端读取**。[服务入口](../squat_capture/cloud/server.py) 组装账号快照、公开榜单和 Overlay 读取器。[路由](../squat_capture/cloud/web/routes/read_routes.py) 先检查会话、角色及来源，再请求[私有快照](../squat_capture/cloud/accounts/account_snapshot.py)。[公开榜单](../squat_capture/cloud/web/routes/public_board_routes.py) 独立检查分享链接、限流和筛选项。[静态资源](../squat_capture/cloud/web/routes/asset_routes.py) 只处理白名单、文件类型和版本标识，压缩、缓存及流量保护仍由 transfer 负责。Windows 下载保留账号权限检查。
- **动画信号**。[只读查询](../squat_capture/cloud/overlay/live/overlay_signals.py) 在原事务中按来源读取奖励兑换、打赏、Bits、完成组、薯条、最新支持和订阅。沿用原顺序、历史门槛、脱敏 ID 和空字段省略规则。实时读取与 SSE 过期检查共用 6 秒窗口，手动试播独立保留 8 秒。未改变历史记录、触发门槛、结算和模板版本。
- **Studio**。[本地试听](../frontend/src/studio/preview/useStudioPreview.js) 自己持有播放器和模拟样本，旧动画结束不会清空新试听。[发布](../frontend/src/studio/publication/useStudioPublication.js) 管理草稿、撤销、冲突和失败状态，[发布数据](../frontend/src/studio/publication/publication.js) 只包含可移植主题、独立的频道绑定和草稿基准版本。手动发送继续使用已保存设置。
- **奖励规则**。[共享草稿模块](../static/cloud/rewardDraft.mjs) 统一旧 Bits 档位、隐藏奖励、未启用来源、授权提示、预设和提交字段。两个入口仍按原页面决定展示哪些打赏来源。无前端构建时依然需要旧版表单，保留 DOM 适配和控件，移除重复的读写逻辑与无调用的刷新函数。[浏览器测试](../tests/browser/reward_editors.py) 比较同一临时频道的两份请求，模拟读取中断及保存失败，验证只有用户再次提交才会重发保存。

本机 Chrome 使用相同的临时频道配置，禁用缓存，进入 /streamlabs 后等待工作区加载，汇总首次完成的响应正文。基线 9d167a1c 为 447,205 字节，本次为 447,377 字节，增加 172 字节。控制台与 Overlay 的 SSE 首包分别为 76 和 231 字节，空闲心跳分别为 9 和 21 字节，前后相同。数据不含 HTTP 头及传输层开销，不能用于推算 Render 账单。

## 建议的后续顺序

| 优先级 | 位置和现状 | 下一步与验收条件 |
| --- | --- | --- |
| P3 | [本地监听服务](../squat_capture/twitch_eventsub_listener.py) 仍负责 HTTP 路由分发和实例组装。摄像头命令、游戏联动、Overlay 状态与投影、Twitch 回调和 HTTP 响应已分离，详见[后端目录](PROJECT_MAP.md#backend-package-map)。 | 后续新增路由沿用独立服务和显式依赖。保持旧启动入口、计数去重和 SSE 续接语义。 |

## 哪些值还需要收口

- **跨端校验**。打赏单位范围 0.01 到 1,000,000、次数上限 100,000 分散在 [表单](../static/cloud/donations.js)、[规则编辑器](../frontend/src/features/rewardRules/model/data.js)、[奖励校验](../squat_capture/cloud/rewards/rules/bonus_rules.py) 和打赏存储。优先补同一组合法与非法输入用例，区分 0 表示不限额和 0 为非法倍率。服务端必须独立校验。
- **兼容枚举**。[importDesign](../frontend/src/shared/overlay/validation.js) 与 [overlay_design.py](../squat_capture/cloud/overlay/studio/overlay_design.py) 分别维护字体、布局和旧版动画枚举。集中前先测试旧模板导入、非法字段拒绝和往返保存。
- **环境和身份**。在前后端源码、脚本和部署目录检索指定主播名、预览账号与开发端口，未发现这些账号或端口写入运行逻辑。正式域名出现在 [离线说明](../frontend/src/console/setup/CompletedSetup.jsx) 和 [Windows 同步客户端](../scripts/streamlabs_counter/sync.py)。前者可移除域名文案，后者携带配对凭据，应保留受信任的目标地址及禁止重定向策略。
- **保留领域约束**。模板起始值归 [seeds.json](../static/cloud/studio/seeds.json)，只用于新实例。欠单上限、访问白名单和导入限制仍由服务端强制执行。用户设置不得覆盖这些边界。

## 本地复查

在隔离环境中运行，浏览器测试需要 Chrome、Playwright 和已构建的前端。测试账号和事件只进入临时数据库。

```sh
npm --prefix frontend run build
npm --prefix frontend test
python -m unittest discover -s tests/python -p "test_cloud*.py"
python -m unittest discover -s tests/python -p "test_activity.py"
python -u tests/browser/studio.py
```
