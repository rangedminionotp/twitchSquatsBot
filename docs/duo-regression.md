# Exerfries Duo 本地改版核对

## 多用户 Play 本地验收

以下记录更新了原型阶段的钱包、邀请与关页恢复结论。后文的单观众限制仅适用于独立的 play-lab。

- 本地启动先构建 frontend，再设 DUO_LOCAL_PLAY=1 和 DUO_CLOUD_PORT=18092，运行 python -B tests/manual/cloud_preview.py。仅测试夹具提供 /preview/live#revenge、/preview/viewer、/preview/second，使用三个独立浏览器配置文件。标签页共用会话，普通窗口与隐身窗口可以分开。预览服务停止后临时库销毁。生产配置默认不注册 Play 写接口，非本地环境拒绝开启。
- 真实代码入口为 /viewer 和 /#revenge。会话决定操作者，配置决定频道，浏览器不能指定身份、余额、能量或价格。Play 不接受匿名会话、其他频道管理员及频道主本人扮演观众。主播只看到自愿加入的名单与挑战进度。观众只能查看本人流水。GET /api/community/play 使用私有快照及条件请求，前台约 8 秒刷新，重新可见和提交后刷新。历史以 before 翻页。
- play_routes.py 处理会话与接口，play_rules.py 集中兑换和上限，play_service.py 管理状态转换，play_ledger.py 定义表、流水和余额。在同一 SQLite 数据库独立建表，接受贡献、发币及挑战进度原子提交。重复请求按频道、账号、请求 ID 和内容校验。撤销贡献冲回原入账，已花出的部分抵扣之后的收入。删除观众会移除其钱包、邀请和流水，已结算的频道游戏总数保留。主播能量只读本轮主播计数，邀请先预留，接受或反弹才消耗。游戏加减只作用于 Play squats，不影响 users.owed、付款、Overlay 或正式同步。
- React 与旧版观众页共用 viewer-progress.mjs。每次识别先在浏览器存储当前账号和频道对应的 run、序号、累计次数、耗时与可选挑战 ID。退出登录或删除数据时清理本页队列。重开时对照服务器当天的已校准 run，过滤已确认、失效和断序记录，只补交连续有效项。未确认的记录只在原浏览器恢复，存储受限时显示提示。浏览器关闭后停止识别，重开需主动开相机和重新校准。服务端只检查进度与时间合理性，无法凭这些元数据证明真人动作。
- 现阶段多人模式只接入已有深蹲识别。抬手、坐姿踏步、模拟支付和身份切换仍只属于独立原型。游戏动画兑换在本人页面播放。未进行真实 OAuth、付款、相机、直播或部署测试。

### 本轮验证和回滚

单元与接口测试通过 659 项，另有一项 POSIX 权限测试在 Windows 跳过。Python 434、前端 166、Play 原型 29、打赏模拟 5、JavaScript 25。构建、git diff --check 和浏览器的 duo、studio、leaderboard_mascots、server_play 通过。浏览器模拟了丢失回执和关页前积压的五条动作，使用独立临时数据，另有控制器测试从识别到写入、销毁和恢复。检查 1440、1024、768、720、390、320px 及 CSS 200% 放大。日志和截图存放在 .test-data/duo-server。

- [主播邀请](../.test-data/duo-server/screens/host-1440.png) · [观众邀请](../.test-data/duo-server/screens/invited-1440.png) · [手机钱包](../.test-data/duo-server/screens/wallet-390.png)
- 关闭临时预览，移除 DUO_LOCAL_PLAY 后重启即可关闭多人功能。若要撤销源码，按 .test-data/duo-server/before.zip 对照恢复本轮修改，保留其他未提交工作，再重建前端。不要对生产数据库执行回滚或删除操作。

## 早期原型验收

改动前基线为 codex/overlay-studio-v2 的 aaf50357，含未跟踪的 frontend/play-lab。计数助手及其原有测试等 7 处工作树修改不属于改版。原型仅作视觉和操作参考。

| 旧入口与操作 | 新入口 | 保留的实现与边界 | 验证 |
|---|---|---|---|
| /、旧 /dashboard、登录退出、首次设置、授权失效、通知 | 原路径与账户菜单 | CloudConsole、ConsoleTopbar、服务端 session | 路由、前进后退、会话、503 重试及临时账号通过。未进行真实 Twitch 登录、退出或续权 |
| /dashboard/settings 概览、调整、监听、奖励、加成、绑定、每日限制、隐私、管理 | 同路径与子页 | 现有 Settings、Beta/Pro 检查 | 设置入口与奖励编辑器、后端鉴权通过。未对真实频道操作隐私、通知、管理或授权 |
| 主播组目标、自动下一组、结束、今日进度、Focus、相机 | Live control → Squat challenge | ConsoleView，原相机、计数和去重服务 | 浏览器验证 100 次目标、Focus 进出。组生命周期、自动开始、相机和去重有自动测试，未用真人和硬件 |
| Streamlabs、OBS、Windows 配对、下载与恢复 | Overlay Studio，兼容 /streamlabs | Browser Source、原 SSE、Windows 助手 | 控制台入口、配对与重连逻辑、双 SSE 测试通过。未安装或实连 OBS、桌面助手 |
| 模板、保存、撤销、重做、动画多选、音量、分档、完成、试播、手动发送 | 同一编辑器 | Studio、动画注册表，保留发送确认边界 | Studio 浏览器回归通过，覆盖 15 项试听、模板、重载、手动发送与草稿。未连接真实直播 |
| Donations 接入、暂停、恢复、解绑、规则与上限、试算 | 主播原设置 | 原 Streamlabs 校验、入账去重 | 隔离环境校验配置、金额换算、限额、重放与两路 Overlay。未实连收款账户 |
| /leaderboard 和公开链接、搜索、并列、时间、分页、展开、Activity、撤销 | 原链接和标签 | 原排行榜、时区、分享权限与统计 | 双榜和分享权限、明细、时区、Activity 统计有测试，浏览器覆盖匿名直达及双榜吉祥物 |
| /history 活动、日历、年度、场次和 PNG 分享 | History | 原 History 与 Recap | History、年度回顾入口和自动刷新通过。未逐个导出各年份及场次 PNG |
| /viewer 登录、隐私、摄像头、社区计数 | Play | ViewerView、useViewer 和 community API | 访客、禁用、分享入口、失败重试及会话身份通过。相机仅做代码与自动化校验 |
| 本地 #home、#play、钱包、兑换、运动 | Play、钱包流水、个人活动 | 原 play-lab/game 与 store，仅预览 | 本地 3 种兑换、每日上限、独立运动进度、刷新通过。无线上钱包服务 |
| 本地 Play 邀请、加入、反弹和 #host | Play、Live control → Revenge Mode | 原挑战状态机，仅预览 | 已测自愿加入、选人、空态、拒绝、取消、换动作、反弹和重复操作。无线上邀请服务 |
| 本地 Play 打赏、目标、自定义金额、动画和回执 | Support | Support、useDonations、隔离 Python 规则计算 | 模拟 13 美元达标、金额试算、回执幂等、外链地址通过，未付款 |

基线日志在本工作树 .test-data/duo-baseline。Python 422 项含 1 项跳过，前端 166、Play 17、打赏 4、Node 10 均通过。Node 需 --experimental-vm-modules。Vite 构建通过。

## 实现与权限

- 原有云端应用的观众入口为 /viewer。会话来自 /api/viewer，匿名读取 /api/community。配置 CLOUD_VIEWER_SHARE_BOARD=1 且频道已有可用分享链接才给出排行榜与欠单。Activity 另需分享授权。公开链接沿用原地址，不提供后台菜单、钱包和私有活动。分享撤销后原接口仍然拒绝请求。
- 仅在 CLOUD_VIEWER_TIP_URL 明确指向当前频道的 HTTPS Streamlabs 打赏页时显示 /viewer#support，进入时停止观众相机。只跳转外部支付页，不从页面点击或回跳推断支付状态。两项设置默认关闭，未修改任何环境文件。
- 云端 Live control 加入频道横幅，保留原控制、Focus 和设置。Overlay Studio 导航仍指向 /streamlabs。榜单、History 和 Studio 复用原页，账户和权限仍由服务端控制。没有迁移数据、改写统计或新增结算端点。
- 本地已有的 frontend/play-lab 继续承载 Paw Coins、多动作、Revenge、目标和演示回执。与云端共用 frontend/src/duo/Channel.jsx、主题、素材和动画匹配器。本地 profile.json 与 config.js 管理预览配置，features.wallet、features.revenge、features.support 控制预览展示。正式构建不引入这些开关或开发工具。没有服务端钱包或邀约协议，不把 localStorage 变成授权凭证。
- 本地 Play 入口 http://127.0.0.1:18736/#play ，另开 /#host 或 /#revenge 同浏览器互通。/#support 的 Simulate tip 只进临时数据库，Open Streamlabs 会去真实打赏页。http://127.0.0.1:18090/preview/live 为完整控制台临时账号，/viewer 是真实代码的社区入口。两个端口的余额相互独立。启动步骤见 frontend/play-lab/README.md。

## REGRESSION 核对记录

| 类别 | 方法、证据与限制 |
|---|---|
| 认证与旧地址 | frontend/tests/navigation.test.js 和 tests/python/test_cloud.py 负责路由、旧书签、分享授权、匿名字段和会话。tests/browser/duo.py 验证登录前相机禁用、授权后重试、访客 Activity、返回、刷新和两个预览视角。正式身份切换未新增 |
| 账号 | tests/browser/studio.py 涵盖账号标题、返回、授权断开、绑定和两套 Reward rules 编辑器，包含 bonus、请求中断和保存失败。Python 覆盖账号、删除、共享上限、时区与访问权限。仅测试数据 |
| 组、摄像头与 Windows | ConsoleView 保留目标、纠错、开关和计数入口。frontend 测试覆盖自动下一组、配对状态、同步状态，Python 覆盖设备所有权、重放与运行状态。未真实采集、配对、发出同步或写入欠单 |
| Overlay 和动画 | tests/browser/studio.py 在本机临时服务跑两路 SSE、试听、静音、替换、发送、配置恢复、Channel Points 与 Donations。frontend 测试覆盖历史、动画防重复、旧模板。未在实体 Streamlabs 和 OBS 听音或推流 |
| Support | test_donation_lab.py 使用隔离 SQLite 和原解析器，support.test.js 检查金额、分档、上限、旧状态、随机轮换、重复回执和目标唯一触发。test_viewer_navigation.py 检查关闭、撤销、无效域名、错账号、附带参数。未请求外部收款页 |
| 排行榜 | test_activity.py、test_cloud.py、navigation.test.js 验证并列、搜索、分页、日期边界、结算值、匿名、分享及撤销。leaderboard_mascots.py 覆盖两端共 10 种视口与资源状态。原榜单列表和展开行为保留 |
| 历史 | 原 Activity、场次回顾、日历、年度回顾及图片导出保留原组件。后台浏览器测试覆盖自动更新与筛选状态，Python 覆盖回顾接口。未逐张对比 PNG 或实测系统剪贴板 |
| 钱包 | 单浏览器同源标签页通过 Web Locks、版本与 storage 事件串行处理，跨标签提示旧操作。覆盖余额不足、欠单为零、每日限额、换日、部分进度、暂停及刷新。无多人钱包，不承诺跨设备或离线重放 |
| Revenge | 本地单观众，未加入时名单为空。已查无搜索结果、选人、能量不足、邀请、反弹、过期、离开、取消、换运动、暂停、退出和跨轮。两种接受与反弹先后顺序均只结算一次。多观众排队、网络断线重连及跨设备仍需服务端 |
| 布局 | 本机 Chrome 无头，桌面、平板和手机模拟宽度 1440、1024、768、720、390、360。检查按钮边界、长昵称、键盘焦点、Escape、减少动态和 200% CSS 缩放。720px 另覆盖 1440px 放大一倍后的可用宽度。未用真机触屏、Safari 或实体相机 |

### 附件中的十个操作

按附件的初始值仅在 game.test.js 和 support.test.js 隔离断言。实际预览保留原来的空钱包、零组进度和单个自愿观众，不创建假名单。

| 操作 | 本地核对 |
|---|---|
| 15 次抬手 | 18 → 23，今日 12 → 17，主播进度和欠单不变 |
| 加一次 | 18 → 13，模拟欠单 1071 |
| 喂猫 | 18 → 15，模拟欠单 1069 |
| Keyboard Warrior | 18 → 8，模拟欠单仍为 1070，浏览器打开视频 |
| 主播记一次 | 本组 5 → 6，欠单 1069，能量 26 |
| 未自愿加入 | 无法邀请。预览不添加原型里的其他模拟观众 |
| 反弹 | 能量 0，模拟欠单 1075，重复无效 |
| 接受并完成 | 余额 23，模拟欠单 1070，不追加奖励 |
| 跳过 | 能量 25，余额 18，模拟欠单 1070 |
| 模拟打赏 | 13 美元令进度从 37 到 50，模拟欠单增加 26，重复回执不增额 |

## 测试命令与结果

| 命令 | 基线 | 改版后 |
|---|---|---|
| npm --prefix frontend test | 166 | 166 |
| node --test frontend/play-lab/*.test.js | 17 | 23 |
| python -B -m unittest discover -s frontend/play-lab -p test_donation_lab.py | 4 | 4 |
| node --experimental-vm-modules --test tests/javascript/*.mjs tests/javascript/*.cjs | 10 | 10 |
| python -B -m unittest discover -v -s tests/python | 421 通过、1 跳过 | 424 通过、1 跳过 |
| npm --prefix frontend run build | 通过 | 通过 |
| python -B tests/browser/studio.py | 通过 | 通过 |
| python -B tests/manual/leaderboard_mascots.py | 未单跑 | 10 通过 |
| python -B tests/browser/duo.py | 新增 | 通过，18 张截图 |

单元及接口合计从 618 通过增至 627 通过。Windows 沿用 1 项 POSIX 文件权限跳过。frontend/package.json 未定义独立 lint 或 typecheck 脚本。原型在本地单独打开体验，未复制原型脚本。生产 JS 未发现角色切换、重置、模拟打赏接口和本地预览用户标识。

基线与终测证据保存在本工作树 .test-data/duo-baseline 和 .test-data/duo-after。终测查 python-fixed.log、frontend.log、lab.log、donations.log、js.log、build-final.log、duo.log、studio-end.log 和 mascots-fixed.log。浏览器切页时本地 HTTP 服务偶有 Windows 10053 客户端断连记录，未导致断言失败。回归中修复了观众样式作用域、隐藏后台重复加载监工猫和放大时顶栏溢出。

## 截图

- play [1440px](../.test-data/duo-after/screens/play1440.png) · [768px](../.test-data/duo-after/screens/play768.png) · [390px](../.test-data/duo-after/screens/play390.png)
- support [1440px](../.test-data/duo-after/screens/support1440.png) · [768px](../.test-data/duo-after/screens/support768.png) · [390px](../.test-data/duo-after/screens/support390.png)
- host [1440px](../.test-data/duo-after/screens/host1440.png) · [768px](../.test-data/duo-after/screens/host768.png) · [390px](../.test-data/duo-after/screens/host390.png)
- revenge [1440px](../.test-data/duo-after/screens/revenge1440.png) · [768px](../.test-data/duo-after/screens/revenge768.png) · [390px](../.test-data/duo-after/screens/revenge390.png)
- console [1440px](../.test-data/duo-after/screens/console1440.png) · [768px](../.test-data/duo-after/screens/console768.png) · [390px](../.test-data/duo-after/screens/console390.png)
- viewer [1440px](../.test-data/duo-after/screens/viewer1440.png) · [768px](../.test-data/duo-after/screens/viewer768.png) · [390px](../.test-data/duo-after/screens/viewer390.png)

## 回滚

先备份当前工作树并关闭本地测试窗口。仅对照下列文件，将本机 .test-data/duo-after/rollback.zip 中 originals 下对应文件还原，新增文件按 added.json 清单移到备份目录。如有后续编辑先比较并保留。重新执行 npm --prefix frontend run build，重启本地预览。没有数据库或环境迁移。原始未跟踪预览另在 .test-data/duo-baseline/play-lab，旧前端产物在 .test-data/duo-baseline/existing。不使用整树重置，不覆盖原先 7 处助手修改。

## 文件清单

修改原有文件（含原有未跟踪预览）
- frontend/play-lab/README.md
- frontend/play-lab/Support.jsx
- frontend/play-lab/art.jsx
- frontend/play-lab/donation_lab.py
- frontend/play-lab/game.js
- frontend/play-lab/game.test.js
- frontend/play-lab/lab.css
- frontend/play-lab/main.jsx
- frontend/play-lab/serve.mjs
- frontend/play-lab/support.js
- frontend/play-lab/support.test.js
- frontend/src/console/CloudConsole.jsx
- frontend/src/console/ConsoleTopbar.jsx
- frontend/src/console/ConsoleView.jsx
- frontend/src/resourceProvider/CloudConsole.js
- frontend/src/viewer/ViewerView.jsx
- frontend/src/viewer/controller.js
- squat_capture/cloud/asset_routes.py
- squat_capture/cloud/read_routes.py
- squat_capture/cloud/server.py
- squat_capture/cloud/settings.py
- static/cloud/exerfries.css
- static/cloud/live-control.css
- static/cloud/viewer.css
- tests/manual/cloud_preview.py

新增文件

- docs/duo-regression.md
- frontend/play-lab/art/Caught-still.webp
- frontend/play-lab/art/Little-Devil-still.webp
- frontend/play-lab/art/Reflected-still.webp
- frontend/play-lab/art/add.svg
- frontend/play-lab/art/arms.svg
- frontend/play-lab/art/feed.svg
- frontend/play-lab/art/hill.svg
- frontend/play-lab/art/lake.svg
- frontend/play-lab/art/march.svg
- frontend/play-lab/art/meadow.svg
- frontend/play-lab/art/wallet.svg
- frontend/play-lab/config.js
- frontend/play-lab/profile.json
- frontend/play-lab/screens.jsx
- frontend/src/duo/Channel.jsx
- frontend/src/duo/PlayPanels.jsx
- squat_capture/cloud/viewer_navigation.py
- static/cloud/channel.css
- tests/browser/duo.py
- tests/python/test_viewer_navigation.py
