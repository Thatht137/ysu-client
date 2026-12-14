# 鸿蒙（HarmonyOS NEXT）适配碎碎念与踩坑记录

记录在鸿蒙原生壳（ArkWeb + RCP + AVSession + Form Kit）真机与模拟器调试中踩到的非直观问题，供后续维护和排查参考。

---

## 1. ArkWeb 对自定义协议 `new URL()` 的解析差异（深链静默失效）

- **现象**：桌面小组件、通知或外部拉起 `orahako://schedule` / `orahako://exams` 时，原生层 `EntryAbility` 已正确收到 `Want` 并透传给前端，但冷热启动均未跳转。
- **原因**：Node.js（Vitest）与新版浏览器支持 WHATWG 的非标准协议 URL 规范，`new URL("orahako://schedule")` 会解析为 `host: "schedule", pathname: ""`。而 ArkWeb（以及未开启 `StandardCompliantNonSpecialSchemeURLParsing` 的旧版 Chromium WebView）会把非标准协议解析为 `host: "", pathname: "//schedule"`，导致校验 `pathname` 时被当成非法路径返回 `null`。
- **做法**：在 `packages/core/sdk/src/deep-link.ts` 中先校验 `${scheme}://` 前缀，再替换为 `https://` 交给 `new URL()` 解析，保证 Node.js、桌面浏览器、Android WebView 与 ArkWeb 行为完全一致。
- **延伸**：`EntryAbility.deepLink(want)` 需要同时兼容 `want.parameters['deepLink']`（直传）、`want.parameters['params']`（卡片路由的 JSON 字符串或对象）以及 `want.uri`；`onNewWant` 收到深链时同步更新 `NativeState.launchUrl`，避免 WebView 尚未就绪时漏掉跳转。

---

## 2. AVSession 媒体封面不跟随 302 与 RCP 流式读取

- **现象**：接入 `native.media-playback@1` 后，直接返回 `200` 图片流的封面可正常显示在系统播控中心，但经服务端 `302` 重定向到第三方 CDN 的封面（如网易云源）始终空白。
- **原因**：
  1. 将 URL 字符串直接赋给 `AVMetadata.mediaImage` 时，图片由系统播控中心进程自行拉取，不跟随 `302` 重定向，也不携带自定义请求头（`artworkHeaders`）。
  2. 改由 App 侧通过 `@kit.RemoteCommunicationKit`（RCP）拉取并经 `@kit.ImageKit` 解码为 `image.PixelMap` 时，挂载 `onDataReceive` 后数据会通过分块回调送达（此时 `response.body` 为 0 字节），需合并分块后再喂给 `image.createImageSource()`。
- **做法**：
  - 在 `MediaPlaybackCapability.ets` 中统一由 RCP 拉图并按最大边 `512px` 等比缩放解码为 `PixelMap`（避免大图超过 AVSession Binder 传输上限），再传给 `setAVMetadata`。
  - 切歌瞬间不要在 `stop()` / `handleError()` 中误取消同一首曲目在途的封面下载；在 `dispose()` 或替换为新图时及时 `close()` 会话并 `release()` 旧 `PixelMap`。

---

## 3. 平台特有权限不要只按 `isNative` 门控

- **现象**：鸿蒙端首次进入初始化向导或打开通知设置页时，会出现已默认勾选 `✓ Allowed` 的「精确日程闹钟」「后台活动（忽略电池优化）」等条目。
- **原因**：`SCHEDULE_EXACT_ALARM`、忽略电池优化和自启动指引均是 Android 专属机制；鸿蒙日程提醒走安装即授的代理提醒（`ohos.permission.PUBLISH_AGENT_REMINDER` + `reminderAgentManager`），不存在对应系统开关。桥接层为了接口形态统一返回了 `granted: true` / `ignored: true`，而 UI 层只判断了 `isNative`。
- **做法**：涉及平台特有权限或能力时，UI 层按 `native.platform === "android"` 或具体 `native.capabilities.has(...)` 门控，不把 `isNative` 等同于 Android。

---

## 4. 原生壳禁用整页双指缩放

- **现象**：Android WebView 上仅设置 `WebSettings.setSupportZoom(false)` 仍无法阻止 Chromium 合成线程的双指缩放；而在 Web 层全局写死 `user-scalable=no` 又会破坏 Surface Pro 等触屏笔记本的浏览器原生手势缩放。
- **做法**：在 `app/layout.tsx` 与 `app/globals.css` 中仅当检测到原生宿主注入的 `globalThis.__ORAHAKO_NATIVE_HOST__` 时，动态给 `<meta name="viewport">` 追加 `maximum-scale=1, user-scalable=no` 并为根元素施加 `touch-action: pan-x pan-y`（局部缩放画布如 `ImageLightbox`、选座地图自带 `touch-action: none` 不受影响），一套方案同时覆盖 Android 与鸿蒙且 Web OTA 即可生效。

---

## 5. 后台音频播放与 ArkWeb JS 保活差异

- 鸿蒙端通过 `ohos.permission.KEEP_BACKGROUND_RUNNING` + `backgroundModes: ["audioPlayback"]` + `AVSession` 保活进程，原生 `AVPlayer` 播完当前曲目与锁屏播控均可正常工作。
- 但鸿蒙 ArkWeb 没有 Android `OrahakoWebView` 重写 `onWindowVisibilityChanged` 的机制；息屏较久后若依赖 WebSocket 房间同步或 JS 定时漂移校正，需在真机上留意 ArkWeb 后台定时器节流情况。
