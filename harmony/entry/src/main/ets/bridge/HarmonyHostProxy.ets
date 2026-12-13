import { bundleManager, common } from '@kit.AbilityKit'
import { deviceInfo } from '@kit.BasicServicesKit'
import { fileIo } from '@kit.CoreFileKit'
import { util } from '@kit.ArkTS'
import { webview } from '@kit.ArkWeb'
import { CapabilityRegistry } from './CapabilityRegistry'
import { writeBytes } from './capabilities/NativeCapability'
import { HttpHandler } from './HttpHandler'
import { NativeState } from './NativeState'

const base64 = new util.Base64Helper()

class AppInfoResult {
  readonly name: string
  readonly id: string
  readonly version: string
  readonly build: string

  constructor(name: string, id: string, version: string, build: string) {
    this.name = name
    this.id = id
    this.version = version
    this.build = build
  }
}

class DeviceInfoResult {
  readonly operatingSystem: string
  readonly osVersion: string
  readonly manufacturer: string
  readonly model: string
  readonly webViewVersion: string
  readonly webEngine: string
  readonly sdkApiVersion: number
  readonly deviceType: string
  readonly abiList: string

  constructor(operatingSystem: string, osVersion: string, manufacturer: string, model: string, webViewVersion: string,
    webEngine: string, sdkApiVersion: number, deviceType: string, abiList: string) {
    this.operatingSystem = operatingSystem
    this.osVersion = osVersion
    this.manufacturer = manufacturer
    this.model = model
    this.webViewVersion = webViewVersion
    this.webEngine = webEngine
    this.sdkApiVersion = sdkApiVersion
    this.deviceType = deviceType
    this.abiList = abiList
  }
}

class SupportedAbisResult {
  readonly supportedAbis: Array<string>

  constructor(supportedAbis: Array<string>) {
    this.supportedAbis = supportedAbis
  }
}

class LaunchUrlResult {
  readonly url?: string

  constructor(url?: string) {
    this.url = url
  }
}

class MediaReadResult {
  readonly data: string

  constructor(data: string) {
    this.data = data
  }
}

class MediaUriResult {
  readonly uri: string

  constructor(uri: string) {
    this.uri = uri
  }
}

interface MediaPayload {
  path?: string
  base64Data?: string
}

export class HarmonyHostProxy {
  private readonly capabilities: CapabilityRegistry
  private readonly http: HttpHandler = new HttpHandler()

  private readonly context: common.UIAbilityContext
  private readonly expectedToken: string

  constructor(context: common.UIAbilityContext, expectedToken: string) {
    this.context = context
    this.expectedToken = expectedToken
    this.capabilities = new CapabilityRegistry(context)
  }

  dispose(): void {
    this.http.dispose()
    this.capabilities.dispose()
  }

  postCall(callId: number, method: string, payloadJson: string, token: string): void {
    const generation = NativeState.documentGeneration
    try {
      this.assertCallAllowed(token)
    } catch (error) {
      NativeState.resolveCall(callId, false, String(error), generation)
      return
    }
    this.executeCall(callId, method, payloadJson)
      .then((result) => {
        NativeState.resolveCall(callId, true, result, generation)
      })
      .catch((error: Error) => {
        NativeState.resolveCall(callId, false, error?.message ?? String(error), generation)
      })
  }

  private assertCallAllowed(token: string): void {
    const currentUrl = NativeState.controller?.getUrl() ?? ''
    if (currentUrl !== 'https://localhost' && !currentUrl.startsWith('https://localhost/')) {
      throw new Error('Harmony host bridge rejected a call from an untrusted origin')
    }
    if (this.expectedToken.length > 0 && token !== this.expectedToken) {
      throw new Error('Harmony host bridge rejected an invalid bridge token')
    }
  }

  private async executeCall(callId: number, method: string, payloadJson: string): Promise<string> {
    if (method === 'capabilitiesDescribe') return this.capabilitiesDescribe()
    if (method === 'capabilitiesAcquire') {
      const args = JSON.parse(payloadJson) as Record<string, string>
      return this.capabilitiesAcquire(args['id'] ?? '')
    }
    if (method === 'capabilitiesRelease') {
      const args = JSON.parse(payloadJson) as Record<string, string>
      return this.capabilitiesRelease(args['token'] ?? '')
    }
    if (method === 'capabilitiesInvoke') {
      const args = JSON.parse(payloadJson) as Record<string, Object>
      const id = typeof args['id'] === 'string' ? (args['id'] as string) : ''
      const capMethod = typeof args['method'] === 'string' ? (args['method'] as string) : ''
      const capPayload = args['payload'] ? JSON.stringify(args['payload']) : '{}'
      return this.capabilitiesInvoke(id, capMethod, capPayload)
    }
    if (method === 'getSupportedAbis') return this.getSupportedAbis()
    if (method === 'httpRequest') return this.httpRequest(callId, payloadJson)
    if (method === 'httpCancel') {
      const args = JSON.parse(payloadJson) as Record<string, number>
      return this.httpCancel(args['callId'] ?? 0)
    }
    if (method === 'getAppInfo') return this.getAppInfo()
    if (method === 'getDeviceInfo') return this.getDeviceInfo()
    if (method === 'getLaunchUrl') return this.getLaunchUrl()
    if (method === 'exitApp') {
      await this.exitApp()
      return '{}'
    }
    if (method === 'mediaFsCall') {
      const args = JSON.parse(payloadJson) as Record<string, Object>
      const action = typeof args['action'] === 'string' ? (args['action'] as string) : ''
      const mediaPayload = args['payload'] ? JSON.stringify(args['payload']) : '{}'
      return this.mediaFsCall(action, mediaPayload)
    }
    throw new Error(`Unknown Harmony host proxy method: ${method}`)
  }

  async capabilitiesDescribe(): Promise<string> {
    return this.capabilities.describe()
  }

  async capabilitiesAcquire(id: string): Promise<string> {
    return this.capabilities.acquire(id)
  }

  async capabilitiesRelease(token: string): Promise<string> {
    return this.capabilities.release(token)
  }

  async capabilitiesInvoke(id: string, method: string, payloadJson: string): Promise<string> {
    return this.capabilities.invoke(id, method, payloadJson)
  }

  async getSupportedAbis(): Promise<string> {
    return JSON.stringify(new SupportedAbisResult(deviceInfo.abiList.split(' ').filter((abi) => abi.length > 0)))
  }

  async httpRequest(callId: number, requestJson: string): Promise<string> {
    return this.http.request(callId, requestJson)
  }

  async httpCancel(callId: number): Promise<string> {
    this.http.cancel(callId)
    return '{}'
  }

  async getAppInfo(): Promise<string> {
    const info = await bundleManager.getBundleInfoForSelf(0)
    return JSON.stringify(new AppInfoResult('Orahako', info.name, info.versionName, String(info.versionCode)))
  }

  async getDeviceInfo(): Promise<string> {
    try {
      const userAgent = NativeState.controller?.getUserAgent() ?? ''
      return JSON.stringify(new DeviceInfoResult('harmony', deviceInfo.osFullName, deviceInfo.manufacture,
        deviceInfo.productModel, userAgent, this.getWebEngine(userAgent), deviceInfo.sdkApiVersion,
        deviceInfo.deviceType, deviceInfo.abiList))
    } catch (error) {
      throw new Error(String(error))
    }
  }

  private getWebEngine(userAgent: string): string {
    try {
      const version = webview.WebviewController.getActiveWebEngineVersion()
      const evergreen = webview.WebviewController.isActiveWebEngineEvergreen()
      let engine = ''
      switch (version) {
        case 0:
          engine = 'ArkWeb System Default'
          break
        case 1:
          engine = 'ArkWeb M114'
          break
        case 2:
          engine = 'ArkWeb M132'
          break
        case 3:
          engine = 'ArkWeb M144'
          break
        case 99999:
          engine = 'ArkWeb Evergreen'
          break
      }
      if (engine.length === 0) return this.webEngineFromUserAgent(userAgent)
      return evergreen && !engine.includes('Evergreen') ? `${engine} (Evergreen)` : engine
    } catch {
      return this.webEngineFromUserAgent(userAgent)
    }
  }

  private webEngineFromUserAgent(userAgent: string): string {
    const match = userAgent.match(/ArkWeb\/(\d+[\d.]*)/)
    return match && match.length > 1 ? `ArkWeb ${match[1]}` : ''
  }

  async getLaunchUrl(): Promise<string> {
    return JSON.stringify(new LaunchUrlResult(NativeState.launchUrl.length > 0 ? NativeState.launchUrl : undefined))
  }

  async exitApp(): Promise<void> {
    try {
      await this.context.terminateSelf()
    } catch (error) {
      throw new Error(String(error))
    }
  }

  async mediaFsCall(action: string, payloadJson: string): Promise<string> {
    const payload = JSON.parse(payloadJson) as MediaPayload
    const relativePath = this.validatePath(payload.path ?? '')
    const root = `${this.context.filesDir}/orahako_media`
    const path = `${root}/${relativePath}`
    try {
      if (action === 'write') {
        const separator = relativePath.lastIndexOf('/')
        if (separator >= 0) fileIo.mkdirSync(`${root}/${relativePath.substring(0, separator)}`, true)
        writeBytes(path, base64.decodeSync(payload.base64Data ?? ''))
        return '{}'
      }
      if (action === 'read') {
        const file = fileIo.openSync(path, fileIo.OpenMode.READ_ONLY)
        try {
          const size = fileIo.statSync(file.fd).size
          const buffer = new ArrayBuffer(size)
          fileIo.readSync(file.fd, buffer)
          return JSON.stringify(new MediaReadResult(base64.encodeToStringSync(new Uint8Array(buffer))))
        } finally {
          try {
            fileIo.closeSync(file)
          } catch {
            // Preserve the read result.
          }
        }
      }
      if (action === 'remove') {
        fileIo.unlinkSync(path)
        return '{}'
      }
      if (action === 'getUri') {
        const encodedPath = relativePath.split('/').map((segment) => encodeURIComponent(segment)).join('/')
        return JSON.stringify(new MediaUriResult(`https://localhost/__orahako_media__/${encodedPath}?t=${Date.now()}`))
      }
      throw new Error(`Unsupported media filesystem action: ${action}`)
    } catch (error) {
      throw new Error(String(error))
    }
  }

  private validatePath(path: string): string {
    if (path.length === 0 || path.startsWith('/') || path.split('/').includes('..')) {
      throw new Error('Media path must be a safe relative path')
    }
    return path
  }
}
