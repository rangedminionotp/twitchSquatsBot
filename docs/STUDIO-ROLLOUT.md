# Exerfries 试播验收

工作区包含新版服务端、React 页面和 Windows 计数助手。上线之前，正式站还没有这版配对接口。安装包中的本机测试可以单独运行。

## 开播前

1. 在 Windows 64 位 Python 3.12 下解压安装包。运行 `scripts/install_counter.py` 下载模型和依赖。打开 `scripts/ExerfriesCameraTest.pyw`。选择与 Streamlabs 原生 Video Capture Device 相同的物理摄像头。在独立测试场景中点 **Start test**，保持未配对。
2. 关闭 Chrome。在站立和坐着时确认不计数，完整蹲起两次，切换两次测试场景后各蹲一次，再退出并重开 Streamlabs 做一次。依次检查本机次数为 2、3、4、5。没有完整起身、遮挡、相机断开和重启时都不该多算一次。某些驱动会独占摄像头，实机需要验证能否同时读取。
3. 选择 **Launch at Windows sign-in and watch for Streamlabs** 可让助手在 Windows 登录时启动。Streamlabs 进程存在时助手就会读取选中的相机，包括没直播或场景隐藏摄像头时。关闭助手或退出 Streamlabs 可停止读取。卸载前先取消自启动。视频、音频和骨骼坐标都不会由计数助手上传。
4. 独立计数不需要 Camera Studio。原先以 **Camera Feed URL** 接收视频的 Browser Source 仍需要 Camera Studio 提供画面。要完全关掉 Chrome，视频来源应使用 Streamlabs 原生摄像头，保留原猫咪 Overlay 来源。

## 上线后的功能入口

| 入口 | 验收内容 |
| --- | --- |
| Live control → Channel setup | Twitch 事件授权、奖励、监听、每日上限和 Overlay 链接。完成后刷新，已保存的进度仍在。 |
| Streamlabs → Auto count | 停止本机计数，获取一次性配对码，在助手里点 Pair PC。核对登录名，设每日上限和每组次数，明确开启 Enable live sync 后再启动助手。 |
| Streamlabs → Check overlay sync | 只读对比 Live control 和已保存的 Overlay 数据，包括欠单、累计、今日、本组和主题。此操作无法判断 Streamlabs 客户端实际渲染是否卡住。 |
| Streamlabs → Overlay theme | 预览配色、字体、紧凑布局、猫咪和榜单。Discard 放弃修改，Save theme 更新原链接。 |
| Streamlabs → Twitch chat | 单独授权后开启。以主播身份公开回复 !squats、!today、!top、!challenges、!exerfries，每频道 10 秒内最多回复一次。 |
| Account settings → Donations | Connect with Streamlabs 在官方页面授权。检查连接、金额、币种和次数。只启用一个对应的打赏来源以免跨平台重复。 |
| Live control → Interactive challenges | 建立按次数、倒计时或手动确认的挑战，绑定专用积分奖励。计次型自定义挑战通过按钮记录，目前摄像头只识别深蹲。 |
| Live control → History & Wrapped | 选择年份，按频道时区核对 12 个月数据和前三名。点击 Download Wrapped PNG 在本地导出。统计基于已留存的记录，无法从导入的欠单还原缺失历史。 |
| Streamlabs → Your plan | 免费账号可建三个自定义挑战。Pro 增加三套配色并取消创建数量上限。撤销后保留已有挑战。 |

## 部署和验收边界

- 使用现有 Render 持久盘和加密密钥，发布前备份数据库。使用 `deploy/cloud/Render.Dockerfile` 构建。正式站手动发布，排除 `.env.cloud`、数据库、缓存和所有本机设备信息。
- 在部署平台填写 Streamlabs 应用的 `CLOUD_STREAMLABS_CLIENT_ID` 和 `CLOUD_STREAMLABS_CLIENT_SECRET`，回调使用 `https://exerfries.onrender.com/auth/streamlabs/callback`。测试应用仅限获准的测试用户。验证拒绝、授权、断开和重复事件。平台的模拟打赏事件会被过滤。
- 站点所有者可给注册用户分配或撤销内测 Pro。可选的 `CLOUD_STRIPE_TEST_KEY` 和 `CLOUD_STRIPE_TEST_PRICE` 只用于 Stripe 测试订阅，配套使用测试循环价格和客户门户。服务器校验订阅归属、状态和价格，定期复查。未启用真实扣款。
- 正式验收使用两个单独授权的测试频道 A、B，分开浏览器会话。各自用已有链接核对初始欠单和进度，勿重置主播链接。仅在测试频道 A 开启同步，等待 Windows counter · Live sync。A 完成一组后核对自动换组，暂停后不增加，达到上限停止。B 的计数、规则、主题和榜单应不变。交换 A/B 重复。同步依赖 Twitch 最近的开播状态，结束时可点 Stop sync 立即停用。
- 使用两个测试频道分别测试聊天、积分绑定和主题。验证倒计时归零，手动完成与计次重试均不会修改深蹲欠单。断开测试设备后再次确认两个控制台和两个原 Overlay。任何真实打赏、公开聊天、付费交易及硬件权限操作都需由对应账号所有者授权。
- 回退时先停止桌面同步和聊天，断开测试打赏，再回到上个已验证的版本。保留持久盘和原加密密钥，不重置已有 Overlay。

## 隔离回归

在已安装项目依赖的工作区根目录运行以下命令。测试使用临时数据库和模拟平台响应。

```powershell
python -m unittest discover -s tests/python -v
node --experimental-vm-modules --test tests/javascript/*.mjs
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run build
python scripts/ExerfriesCameraTest.pyw --self-test
```

最后一项使用本机依赖和姿态模型处理合成像素。它不会打开真实摄像头。
