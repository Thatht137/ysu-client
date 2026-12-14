<div align="center">
  <img src="public/icon.svg" alt="Orahako" width="88" height="88" />
  <h1>酸橙盒 Orahako</h1>
  <p>面向大学通用线上服务的第三方客户端，构建于可替换微内核插件架构之上</p>
  <p>
    <a href="PLUGIN_ARCHITECTURE.md">插件组合架构</a> ·
    <a href="docs/UI_GUIDELINES.md">UI 规范</a> ·
    <a href="packages/core/sdk/README.md">API v1 SDK</a> ·
    <a href="packages/core/cli/README.md">插件 CLI</a> ·
    <a href="https://github.com/Youwenqwq/orahako/releases">下载应用</a>
  </p>
</div>

> [!NOTE]
> 本项目处于 **0.x 开发者预览阶段**。API v1、清单格式、Slot、Provider 与运行时行为可能发生不兼容变更；插件作者应约束 `apiVersion` 与 `minAppVersion`。

内核只负责组合、ZIP / 插件作用域生命周期、恢复和通用 Native bridge；通用应用服务、可选教务运行时、燕大 Provider 与默认界面都由可替换插件提供。

## 架构速览

API v1 将通用契约与内核、运行时服务、教务能力、客户端 UI、业务插件和应用组合分别放在 `packages/{core,runtime,edu,client,plugins,bundle}`，所有运行时页面通过 `ctx.router` 以根路径查询参数定位（如 `/?route=schedule`）。

默认应用按 `platform → academic → ysu` 叠加三个 Bundle：非教务应用只需平台 Bundle，不依赖 Provider、会话或教务查询；燕大组合在教务 Bundle 之上加入燕大 Provider 与应用配置。更多边界与生命周期约束见 [插件组合架构](PLUGIN_ARCHITECTURE.md)。

## 安装应用

### Android

从 [GitHub Releases](https://github.com/Youwenqwq/orahako/releases) 下载对应架构的签名 APK 安装（绝大多数现代机型选择 `arm64-v8a`，旧 32 位机型选择 `armeabi-v7a`，不确定可选 `universal`）。安装后支持应用内 Web OTA 热更新与 APK 版本检查。

### HarmonyOS NEXT（实验性）

当前 HarmonyOS NEXT 支持仍处于**实验性阶段**，部分原生能力与机型适配仍在持续完善中；欢迎通过 [GitHub Issues](https://github.com/Youwenqwq/orahako/issues) 反馈问题或提交 Pull Request 参与共建。

从 [GitHub Releases](https://github.com/Youwenqwq/orahako/releases) 下载未签名安装包（`app-harmony-*-unsigned.hap`），通过社区自签工具（支持电脑或 Android 手机无线调试连接）或 DevEco Studio 自动签名安装。安装后同样支持应用内 Web OTA 热更新，详细步骤见 [HarmonyOS NEXT 体验与安装指南](docs/HARMONY_INSTALL.md)。

### Web / PWA

酸橙盒 Web 端为纯静态导出产物，可自行托管到任意静态站点服务（GitHub Pages、Cloudflare Pages、EdgeOne Makers、Nginx 等），并在浏览器菜单中选择“添加到主屏幕”作为 PWA 使用：

```sh
pnpm install
APP_DEPLOYMENT=pwa pnpm run build
# 若部署在子路径（例如 /app 或 /orahako），额外指定 APP_BASE_PATH=/app
# 部署到 GitHub Pages 时，在 dist/ 根目录添加空文件 .nojekyll
```

将生成的 `dist/` 目录上传至静态托管服务即可。由于浏览器同源策略限制，Web 端访问教务或外部站点需要配置边缘代理，可参考 [自建 Web 边缘代理指南](docs/EDGE_PROXY.md) 在 3 分钟内部署自己的 Cloudflare Workers 或 EdgeOne 代理节点。

### 数据与兼容性

原生端直接访问学校系统；Web 端经边缘代理按域名白名单转发。内置插件不提供集中存储教务数据的业务后端。Android 与 HarmonyOS NEXT 的教务凭据使用系统安全存储；Web 没有同等安全存储保证。

Android 要求 8.0（API 26）及以上，系统 WebView 至少为 Chromium 111；HarmonyOS NEXT 要求 5.0（API 12）及以上；Web 端要求 Chromium 内核高于 119。

## 功能与插件

默认组合提供成绩与 GPA、日程、考试与补考、学生信息、培养方案、评教、校园服务、通知、桌面小组件和扩展 Shell；具体可用功能由当前 Provider 的能力切片与 `supportedPlugins` 决定。

- **插件与市场**：应用内市场由社区仓库 [`orahako-community/plugin-registry`](https://github.com/orahako-community/plugin-registry) 维护（插件作者可通过 Pull Request 提交声明式收录），安装包下载后强制校验 SHA-256。应用内插件管理器也支持从本地安装可信来源的 ZIP 包。
- **安全边界**：插件与宿主共享 JS 运行环境，可访问凭据、会话、网络与 Native 能力，请只安装可信来源。

## 开发与验证

```sh
pnpm install
pnpm run dev
pnpm run typecheck
pnpm run lint
pnpm run test
pnpm run verify-architecture
pnpm run format:check
pnpm run build
pnpm run build:packages
pnpm plugin pack <plugin-directory> [output.zip]
```

外部包的 API v1 清单、共享模块 `PLATFORM_MODULES`、独立仓库使用 `@orahako/sdk` 与 `@orahako/cli` 打包及发布流程见 [SDK 指南](packages/core/sdk/README.md) 与 [CLI 文档](packages/core/cli/README.md)。公共 npm 包（`@orahako/sdk`、`@orahako/ui-primitives`、`@orahako/academic-sdk`、`@orahako/cli`）由 `pnpm run build:packages` 构建，并通过 `pnpm run publish:packages` 发布。

Android 组合验证：

```sh
pnpm run build
npx cap sync
cd android && ./gradlew verifyNativeComposition testDebugUnitTest
```

HarmonyOS NEXT 同步与构建：

```sh
pnpm run build
pnpm run sync:harmony
cd harmony && hvigorw assembleHap --no-daemon
```

发布入口（详细流程与校验规范见 [发布指南](docs/RELEASE.md)）：

```sh
pnpm run release
```

## 相关项目与协议

- [orahako-community/plugin-registry](https://github.com/orahako-community/plugin-registry) — 社区插件市场索引与 ZIP 分发仓库

### 致谢

- [@sippingwater](https://github.com/sippingwater) — 在 [#28](https://github.com/Youwenqwq/orahako/pull/28) 中进行了早期的 HarmonyOS NEXT 适配探索与实况窗（LiveViewKit）实践。
- [@houzijun3](https://github.com/houzijun3) — 在社区移植项目 [houzijun3/orahako-hmos](https://github.com/houzijun3/orahako-hmos)（已归档）中进行了 HarmonyOS 适配实践；本项目在 HUKS 加密存储、ArkWeb 安全边界、安装包自动校验与离线开源鸣谢等方向参考了其工程思路。

本项目源代码按 [GPL-3.0 协议](LICENSE) 开放。
