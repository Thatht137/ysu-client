import { bundleManager, common } from '@kit.AbilityKit'
import { deviceInfo } from '@kit.BasicServicesKit'
import { fileIo } from '@kit.CoreFileKit'
import { util } from '@kit.ArkTS'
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

  constructor(operatingSystem: string, osVersion: string, manufacturer: string, model: string, webViewVersion: string) {
    this.operatingSystem = operatingSystem
    this.osVersion = osVersion
    this.manufacturer = manufacturer
    this.model = model
    this.webViewVersion = webViewVersion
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

  constructor(context: common.UIAbilityContext) {
    this.context = context
    this.capabilities = new CapabilityRegistry(context)
  }

  dispose(): void {
    this.capabilities.dispose()
  }

  postCall(callId: number, method: string, payloadJson: string): void {
    this.executeCall(method, payloadJson)
      .then((result) => {
        NativeState.resolveCall(callId, true, result)
      })
      .catch((error: Error) => {
        NativeState.resolveCall(callId, false, error?.message ?? String(error))
      })
  }

  private async executeCall(method: string, payloadJson: string): Promise<string> {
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
    if (method === 'httpRequest') return this.httpRequest(payloadJson)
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

  async httpRequest(requestJson: string): Promise<string> {
    return this.http.request(requestJson)
  }

  async getAppInfo(): Promise<string> {
    const info = await bundleManager.getBundleInfoForSelf(0)
    return JSON.stringify(new AppInfoResult('Orahako', info.name, info.versionName, String(info.versionCode)))
  }

  async getDeviceInfo(): Promise<string> {
    try {
      return JSON.stringify(new DeviceInfoResult('harmony', deviceInfo.osFullName, deviceInfo.manufacture,
        deviceInfo.productModel, NativeState.controller?.getUserAgent() ?? ''))
    } catch (error) {
      throw new Error(String(error))
    }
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
        return JSON.stringify(new MediaUriResult(`https://localhost/__orahako_media__/${relativePath}?t=${Date.now()}`))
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
