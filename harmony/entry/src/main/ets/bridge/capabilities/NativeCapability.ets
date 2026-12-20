import { fileIo } from '@kit.CoreFileKit'

export interface CapabilityDescriptor {
  id: string
  version: number
  methods: Array<string>
}

export interface NativeCapability {
  readonly descriptor: CapabilityDescriptor
  invoke(method: string, payload: Record<string, Object>): Promise<Object>
}

export interface NativeCapabilityLifecycle {
  onForeground(): void
  onBackground(): void
  dispose(): void
}

export function requiredString(payload: Record<string, Object>, key: string): string {
  const value = payload[key]
  if (typeof value !== 'string' || value.length === 0) throw new Error(`${key} must be a non-empty string`)
  return value
}

export function optionalString(payload: Record<string, Object>, key: string): string | undefined {
  const value = payload[key]
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined
}

export function writeBytes(path: string, bytes: Uint8Array): void {
  let file: fileIo.File | null = null
  try {
    file = fileIo.openSync(path, fileIo.OpenMode.READ_WRITE | fileIo.OpenMode.CREATE | fileIo.OpenMode.TRUNC)
    fileIo.writeSync(file.fd, bytes.buffer as ArrayBuffer)
  } catch (error) {
    throw new Error(String(error))
  } finally {
    if (file !== null) {
      try {
        fileIo.closeSync(file)
      } catch {
        // Preserve the original write result.
      }
    }
  }
}
