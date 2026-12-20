<p align="center">
  <img src="public/icon.svg" width="128" height="128" alt="Fighting Club 图标" />
</p>

<h1 align="center">Fighting Club</h1>

<p align="center">
  燕山大学教务系统第三方 Android 客户端
</p>

---

> **The first rule of Fight Club is: you do not talk about Fight Club.**
>
> **搏击俱乐部的第一条规则是：不要谈论搏击俱乐部。**

---

## 这是什么

Fighting Club 是面向燕山大学学生的第三方客户端，基于 [Orahako（原燕大终端）](https://github.com/Youwenqwq/orahako) 的插件架构开发，与燕山大学官方无隶属关系。

应用内置燕大教务服务，支持课表、成绩与绩点、考试、空教室、培养方案和评教。校园卡、缴费、电费、创新创业学分、劳动教育和综合测评等功能已拆为可选插件。

## 隐私与更新

- Android 端直接连接学校系统，登录凭据保存在设备的安全存储中。首次从旧版升级请安装完整 APK，并重新登录。
- 应用从 [本仓库的 GitHub Releases](https://github.com/Thatht137/ysu-client/releases) 获取更新，校验安装包和网页资源包的 SHA-256。可在「设置 → 在线服务与隐私」关闭自动检查。
- 不启用匿名统计、反馈、公告、在线课表分享和日历托管。仍可在本机导出日历文件或同步到系统日历。
- 在「设置 → 扩展管理」安装、更新或移除插件。插件市场默认关闭，可在「设置 → 在线服务与隐私」开启。开启后从 GitHub 读取[社区目录](https://github.com/orahako-community/plugin-registry)并下载插件，也可以配置自己的来源或从本地导入 ZIP。插件与应用共享权限，可访问登录信息、教务数据和网络。请只安装可信来源的插件。

## 安装

从 [GitHub Releases](https://github.com/Thatht137/ysu-client/releases) 下载最新的 APK 安装包。

如遇下载问题，可在「关于」页的连接设置中配置 GitHub 代理。

## 兼容性

Android 8.0 及以上，系统 WebView 要求 Chromium 111 及以上。

## 本地构建

使用 Node.js 26、仓库指定的 pnpm、JDK 21 和 Android SDK 37。

```sh
pnpm install --frozen-lockfile
pnpm run build
pnpm exec cap sync android
cd android
./gradlew verifyNativeComposition testDebugUnitTest assembleDebug
```

Windows 使用 `gradlew.bat`。插件开发见[架构说明](PLUGIN_ARCHITECTURE.md)，发布步骤见[发布说明](docs/RELEASE.md)。

## 致谢与协议

本项目 fork 自 [Youwenqwq/orahako](https://github.com/Youwenqwq/orahako)，感谢原作者的开源贡献。
业务逻辑参考以下项目实现：

- [ysu-sdk](https://github.com/Youwenqwq/ysu-sdk) — 教务系统 SDK
- [ysu-api](https://github.com/Youwenqwq/ysu-api) — 教务系统 API 服务

本 Fork 沿用原项目的 [GPL-3.0 协议](LICENSE) 开放源代码。依照 GPL-3.0 要求：

- 本仓库公开完整修改后的源代码
- 保留原作者署名与 LICENSE 文件
- 任何基于本仓库的再分发必须同样采用 GPL-3.0 并开源

---

<p align="center">
  <em>The second rule of Fight Club is: you DO NOT talk about Fight Club.</em><br/>
  <em>搏击俱乐部的第二条规则是：绝对不要谈论搏击俱乐部。</em>
</p>
