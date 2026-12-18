# Android 原生壳适配与踩坑记录

记录在 Android 原生壳（Capacitor WebView + OkHttp + QuickJS 后台运行时）真机调试与系统版本适配中遇到的非直观问题，供后续维护和排查参考。

---

## 1. Android 17 (API 37) 默认启用 Certificate Transparency 导致国产 ROM 报 `NOT_ENOUGH_SCTS`

- **现象**：
  - 设备升级到 Android 17（如 ColorOS 17 / API 37）后，运行 `targetSdk = 37` 的客户端时，前台 WebView、原生 HTTP 以及 QuickJS 后台巡检（`OrahakoBgJs`）均可能出现 TLS 握手失败：
    - `OrahakoBgJs`: `Certificate chain does not conform to required transparency policy: NOT_ENOUGH_SCTS`
    - `cr_X509Util` / Chromium WebView: `Failed to validate the certificate chain, error: ... NOT_ENOUGH_SCTS`（`net_error -202`）
  - 实测受影响域名（如 `*.ysu.edu.cn`、`*.campusphere.net`、`*.campushoy.com`）的 DigiCert / GeoTrust 证书均正常嵌入了 3 条有效 SCT，并非服务端缺少 SCT 或应用侧代码回归。
- **原因**：
  - Android 17（`targetSdk = 37`）起，系统 Conscrypt `X509TrustManager` 默认强制开启 Certificate Transparency（CT）校验（API 36 及以下默认关闭）。
  - 在海外 GMS 设备上，Conscrypt 的系统 CT 日志列表通过 Google Play System Updates / Mainline 动态更新；而在缺少 GMS 动态更新的国产 OEM Android 17 ROM（ColorOS、HyperOS、OriginOS 等）上，本地 CT 日志列表依赖系统固件 OTA 静态更新。
  - 当本地静态 CT 日志列表滞后于 2026–2027 年轮换的新日志时，Conscrypt 无法识别足够数量的 SCT，导致共享系统 `X509TrustManager` 的 OkHttp（含原生 HTTP 与 `OrahakoBgJs`）以及 Chromium WebView 同时硬失败。
- **做法**：
  - 在 `android/app/src/main/res/xml/network_security_config.xml` 的 `<base-config>` 中显式配置 Android 官方关闭项 `<certificateTransparency enabled="false" />`（对应提交 `98242e28`）。
  - 相比仅在 `<domain-config>` 中逐域名豁免，或将 `targetSdkVersion` 回退到 36，在 `<base-config>` 统一关闭可覆盖所有内置及外部学校 Provider / 插件，同时保持 `targetSdk = 37`。
  - **安全边界**：该项仅关闭 Conscrypt CT 策略校验，标准 TLS 证书链、域名匹配与有效期校验均保持完整启用。
  - **交付注意**：`network_security_config.xml` 编译在原生 APK 内，不能通过 Web OTA 下发；相关改动需递增 `android/app/build.gradle` 的 `versionName` 并安装新版 APK 生效。
