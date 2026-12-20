# Fighting Club 发布

Android 与网页资源使用相同版本。更新 `package.json`、`android/app/build.gradle` 的 `versionName` 和 `CHANGELOG.md`，核对版本后运行构建和测试。

本仓库的 [Release 工作流](../.github/workflows/release.yml) 在推送 `v<版本号>` 标签时启动，也可以从 Actions 选择已有标签。工作流使用 Fighting Club 的签名配置，生成通用 APK、`dist.zip` 和 `version.json`，发布到 [Thatht137/ysu-client](https://github.com/Thatht137/ysu-client/releases)。

- 保留应用包名 `com.thatht137.fightingclub` 与原签名。APK 版本码由主版本、次版本、修订号和发布阶段计算。发布前用 `./gradlew -q :app:printReleaseVersion` 核对。
- 正式版写入 `channels.stable`，预发布版写入 `channels.prerelease`。客户端读取对应发布标签的清单，并校验 APK 与网页资源的 SHA-256。
- 首次升级到插件架构需要安装新版 APK。旧壳缺少新原生接口，不能单独安装新版网页资源。发布后核对更新清单中的最低版本码与对应 APK。
- 同步上游后，按实际引入的上游版本维护 `app/composition/source.ts` 中的插件宿主版本。这个版本仅用于判断插件是否兼容。
