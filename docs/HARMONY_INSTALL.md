# HarmonyOS NEXT 本地构建

本仓库的发布工作流仅分发 Android 版本。鸿蒙工程使用独立的原生接口，包名为 `com.thatht137.fightingclub`。在本地安装测试时使用自己的调试签名。

1. 安装 [Node.js](https://nodejs.org/)、`pnpm` 以及 [DevEco Studio](https://developer.huawei.com/consumer/cn/deveco-studio/)。
2. 在仓库根目录运行以下命令，构建前端并同步鸿蒙桥接与资源。
   ```sh
   pnpm install --frozen-lockfile
   pnpm run build
   pnpm run sync:harmony
   ```
3. 用 DevEco Studio 打开仓库内的 `harmony/` 目录。
4. 通过 USB 或无线调试连接真机，在 **File → Project Structure → Signing Configs** 中登录华为账号并勾选 **Automatically generate signature**。
5. 点击运行即可自动签名并安装到真机。如需仅导出未签名包，可在 `harmony/` 目录执行 `hvigorw assembleHap --no-daemon`。

> [!NOTE]
> 请勿将本地自动生成的 `harmony/.sign/` 目录或个人 `signingConfigs` 提交到 Git 仓库。
