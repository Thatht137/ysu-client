import { common } from '@kit.AbilityKit'
import { preferences } from '@kit.ArkData'
import { util } from '@kit.ArkTS'
import { vibrator } from '@kit.SensorServiceKit'
import { fileIo } from '@kit.CoreFileKit'
import { NativeState } from './NativeState'

const base64 = new util.Base64Helper()

class EmptyResult {}

class WebViewCheckResult {
  readonly version: number
  readonly userAgent: string

  constructor(version: number, userAgent: string) {
    this.version = version
    this.userAgent = userAgent
  }
}

class ClearedResult {
  readonly cleared: boolean = true
}

class KeysResult {
  readonly keys: Array<string>

  constructor(keys: Array<string>) {
    this.keys = keys
  }
}

class SecureValueResult {
  readonly value: string | null

  constructor(value: string | null) {
    this.value = value
  }
}

class UriResult {
  readonly uri: string

  constructor(uri: string) {
    this.uri = uri
  }
}

class HapticsSupportResult {
  readonly hasVibrator: boolean

  constructor(hasVibrator: boolean) {
    this.hasVibrator = hasVibrator
  }
}

class PerformedResult {
  readonly performed: boolean = true
}

class CapabilityDescriptions {
  readonly capabilities: Array<CapabilityDescriptor>

  constructor(capabilities: Array<CapabilityDescriptor>) {
    this.capabilities = capabilities
  }
}

class LeaseResult {
  readonly token: string
  readonly id: string
  readonly version: number
  readonly dependencies: Array<string>

  constructor(token: string, id: string, version: number, dependencies: Array<string>) {
    this.token = token
    this.id = id
    this.version = version
    this.dependencies = dependencies
  }
}

class ReleasedResult {
  readonly released: boolean

  constructor(released: boolean) {
    this.released = released
  }
}

export interface CapabilityDescriptor {
  id: string
  version: number
  methods: Array<string>
}

export interface NativeCapability {
  readonly descriptor: CapabilityDescriptor
  invoke(method: string, payload: Record<string, Object>): Promise<Object>
}

function requiredString(payload: Record<string, Object>, key: string): string {
  const value = payload[key]
  if (typeof value !== 'string' || value.length === 0) throw new Error(`${key} must be a non-empty string`)
  return value
}

function safeRelativePath(path: string): string {
  if (path.length === 0 || path.startsWith('/') || path.split('/').includes('..')) {
    throw new Error('Media path must be a safe relative path')
  }
  return path
}

export function writeBytes(path: string, bytes: Uint8Array): void {
  const file = fileIo.openSync(path, fileIo.OpenMode.READ_WRITE | fileIo.OpenMode.CREATE | fileIo.OpenMode.TRUNC)
  try {
    fileIo.writeSync(file.fd, bytes.buffer as ArrayBuffer)
  } finally {
    fileIo.closeSync(file)
  }
}

class WebViewCapability implements NativeCapability {
  readonly descriptor: CapabilityDescriptor = {
    id: 'native.webview',
    version: 1,
    methods: ['check', 'checkWebView', 'getSafeArea', 'initSafeArea', 'setSystemBarAppearance'],
  }

  async invoke(method: string, payload: Record<string, Object>): Promise<Object> {
    if (method === 'getSafeArea') return NativeState.safeArea
    if (method === 'initSafeArea') {
      NativeState.applySafeArea()
      return new EmptyResult()
    }
    if (method === 'setSystemBarAppearance') {
      const isDark = payload['isDark'] === true
      await NativeState.mainWindow?.setWindowSystemBarProperties({
        statusBarContentColor: isDark ? '#FFFFFF' : '#000000',
        navigationBarContentColor: isDark ? '#FFFFFF' : '#000000',
      })
      return new EmptyResult()
    }
    if (method === 'check' || method === 'checkWebView') {
      const userAgent = NativeState.controller?.getUserAgent() ?? ''
      const match = /Chrome\/(\d+)/.exec(userAgent)
      return new WebViewCheckResult(match ? Number(match[1]) : 132, userAgent)
    }
    throw new Error(`Unsupported native.webview method: ${method}`)
  }
}

class SecureStorageCapability implements NativeCapability {
  readonly descriptor: CapabilityDescriptor = {
    id: 'native.secure-storage',
    version: 1,
    methods: ['getItem', 'setItem', 'removeItem', 'get', 'set', 'remove', 'clear', 'keys'],
  }
  private store: preferences.Preferences | null = null

  private readonly context: common.Context

  constructor(context: common.Context) {
    this.context = context
  }

  private async getStore(): Promise<preferences.Preferences> {
    if (!this.store) {
      this.store = await preferences.getPreferences(this.context, 'orahako_secure_storage')
    }
    return this.store
  }

  async invoke(method: string, payload: Record<string, Object>): Promise<Object> {
    const store = await this.getStore()
    if (method === 'clear') {
      await store.clear()
      await store.flush()
      return new ClearedResult()
    }
    if (method === 'keys') return new KeysResult(Object.keys(store.getAllSync()))
    const normalized = method === 'get' ? 'getItem' : method === 'set' ? 'setItem' : method === 'remove' ? 'removeItem' : method
    const key = requiredString(payload, 'key')
    if (normalized === 'getItem') {
      const values = store.getAllSync() as Record<string, preferences.ValueType>
      const value = values[key]
      return new SecureValueResult(typeof value === 'string' ? value : null)
    }
    if (normalized === 'setItem') {
      await store.put(key, requiredString(payload, 'value'))
      await store.flush()
      return new EmptyResult()
    }
    if (normalized === 'removeItem') {
      await store.delete(key)
      await store.flush()
      return new EmptyResult()
    }
    throw new Error(`Unsupported native.secure-storage method: ${method}`)
  }
}

class FilesCapability implements NativeCapability {
  readonly descriptor: CapabilityDescriptor = {
    id: 'native.files',
    version: 1,
    methods: ['saveImageToGallery'],
  }

  private readonly context: common.Context

  constructor(context: common.Context) {
    this.context = context
  }

  async invoke(method: string, payload: Record<string, Object>): Promise<Object> {
    if (method !== 'saveImageToGallery') throw new Error(`Unsupported native.files method: ${method}`)
    const mimeType = typeof payload['mimeType'] === 'string' ? payload['mimeType'] as string : 'image/jpeg'
    const extension = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg'
    const fileName = typeof payload['fileName'] === 'string' ? safeRelativePath(payload['fileName'] as string) : `orahako_${Date.now()}.${extension}`
    const directory = `${this.context.filesDir}/orahako_media/gallery`
    fileIo.mkdirSync(directory, true)
    const relativePath = `gallery/${fileName}`
    writeBytes(`${this.context.filesDir}/orahako_media/${relativePath}`, base64.decodeSync(requiredString(payload, 'base64')))
    return new UriResult(`https://localhost/__orahako_media__/${relativePath}?t=${Date.now()}`)
  }
}

class HapticsCapability implements NativeCapability {
  readonly descriptor: CapabilityDescriptor = {
    id: 'native.haptics',
    version: 1,
    methods: ['perform', 'getCapabilities'],
  }
  private readonly durations: Map<string, number> = new Map([
    ['tap', 10],
    ['longPress', 18],
    ['segmentTick', 6],
    ['segmentFrequentTick', 4],
    ['toggleOn', 12],
    ['toggleOff', 8],
    ['gestureThresholdActivate', 12],
    ['gestureThresholdDeactivate', 8],
    ['dragStart', 12],
    ['gestureStart', 10],
    ['gestureEnd', 8],
    ['confirm', 24],
    ['reject', 32],
  ])

  async invoke(method: string, payload: Record<string, Object>): Promise<Object> {
    if (method === 'getCapabilities') {
      return new HapticsSupportResult(vibrator.getVibratorInfoSync().length > 0)
    }
    if (method !== 'perform') throw new Error(`Unsupported native.haptics method: ${method}`)
    const effect = requiredString(payload, 'effect')
    const duration = this.durations.get(effect)
    if (duration === undefined) throw new Error(`Unknown haptic effect: ${effect}`)
    await vibrator.startVibration({ type: 'time', duration }, { id: 0, usage: 'touch' })
    return new PerformedResult()
  }
}

export class CapabilityRegistry {
  private readonly capabilities: Map<string, NativeCapability> = new Map()
  private readonly leases: Map<string, string> = new Map()
  private leaseCounter: number = 0

  constructor(context: common.Context) {
    const all: Array<NativeCapability> = [
      new WebViewCapability(),
      new SecureStorageCapability(context),
      new FilesCapability(context),
      new HapticsCapability(),
    ]
    for (const capability of all) this.capabilities.set(capability.descriptor.id, capability)
  }

  describe(): string {
    return JSON.stringify(new CapabilityDescriptions(Array.from(this.capabilities.values()).map((item) => item.descriptor)))
  }

  acquire(idWithVersion: string): string {
    const separator = idWithVersion.lastIndexOf('@')
    const id = separator >= 0 ? idWithVersion.substring(0, separator) : idWithVersion
    const version = separator >= 0 ? Number(idWithVersion.substring(separator + 1)) : 1
    const capability = this.capabilities.get(id)
    if (!capability || capability.descriptor.version !== version) throw new Error(`Capability is unavailable: ${idWithVersion}`)
    const token = `harmony-${++this.leaseCounter}-${Date.now()}`
    this.leases.set(token, idWithVersion)
    return JSON.stringify(new LeaseResult(token, id, version, []))
  }

  release(token: string): string {
    return JSON.stringify(new ReleasedResult(this.leases.delete(token)))
  }

  async invoke(idWithVersion: string, method: string, payloadJson: string): Promise<string> {
    const separator = idWithVersion.lastIndexOf('@')
    const id = separator >= 0 ? idWithVersion.substring(0, separator) : idWithVersion
    const capability = this.capabilities.get(id)
    if (!capability) throw new Error(`Capability is unavailable: ${idWithVersion}`)
    const payload = JSON.parse(payloadJson) as Record<string, Object>
    return JSON.stringify(await capability.invoke(method, payload))
  }
}
