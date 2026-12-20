import { common, Want, wantConstant } from '@kit.AbilityKit'
import { util } from '@kit.ArkTS'
import { fileIo, fileUri, hash } from '@kit.CoreFileKit'
import { rcp } from '@kit.RemoteCommunicationKit'
import { NativeState } from '../NativeState'
import { CapabilityDescriptor, NativeCapability, requiredString, writeBytes } from './NativeCapability'
import { exportFileWithPicker, safeDownloadFileName } from './FileExporter'

const MAX_DOWNLOAD_BYTES = 256 * 1024 * 1024

const base64 = new util.Base64Helper()

class UriResult {
  readonly uri: string

  constructor(uri: string) {
    this.uri = uri
  }
}

class ExportTextFileResult {
  readonly fileName: string
  readonly savedToDownloads: boolean = true
  readonly shared: boolean = false

  constructor(fileName: string) {
    this.fileName = fileName
  }
}

class DownloadProgress {
  readonly percent: number

  constructor(percent: number) {
    this.percent = percent
  }
}

class FilesCapabilityEvent {
  readonly capabilityId: string = 'native.files'
  readonly event: string
  readonly data: DownloadProgress

  constructor(event: string, data: DownloadProgress) {
    this.event = event
    this.data = data
  }
}

class DownloadFileResult {
  readonly path: string

  constructor(path: string) {
    this.path = path
  }
}

class OpenFileResult {
  readonly opened: boolean

  constructor(opened: boolean) {
    this.opened = opened
  }
}

class ExportFileResult {
  readonly saved: boolean
  readonly uri: string

  constructor(saved: boolean, uri: string) {
    this.saved = saved
    this.uri = uri
  }
}

class ClearDirectoryResult {
  readonly cleared: boolean

  constructor(cleared: boolean) {
    this.cleared = cleared
  }
}

function safeRelativePath(path: string): string {
  if (path.length === 0 || path.startsWith('/') || path.split('/').includes('..')) {
    throw new Error('Media path must be a safe relative path')
  }
  return path
}

export class FilesCapability implements NativeCapability {
  readonly descriptor: CapabilityDescriptor = {
    id: 'native.files',
    version: 1,
    methods: ['saveImageToGallery', 'exportTextFile', 'downloadFile', 'openFile', 'exportFile', 'clearDirectory'],
  }

  private readonly context: common.UIAbilityContext
  private readonly downloadsDir: string
  private activeSession: rcp.Session | null = null
  private disposed: boolean = false

  constructor(context: common.UIAbilityContext) {
    this.context = context
    this.downloadsDir = `${context.cacheDir}/orahako_downloads`
  }

  async invoke(method: string, payload: Record<string, Object>): Promise<Object> {
    if (method === 'saveImageToGallery') return this.saveImageToGallery(payload)
    if (method === 'exportTextFile') return this.exportTextFile(payload)
    if (method === 'downloadFile') return this.downloadFile(payload)
    if (method === 'openFile') return this.openFile(payload)
    if (method === 'exportFile') return this.exportFile(payload)
    if (method === 'clearDirectory') return this.clearDirectory()
    throw new Error(`Unsupported native.files method: ${method}`)
  }

  dispose(): void {
    this.disposed = true
    const session = this.activeSession
    this.activeSession = null
    if (session === null) return
    try {
      session.cancel()
    } catch {
      // The transfer has already completed or failed.
    }
  }

  private async downloadFile(payload: Record<string, Object>): Promise<DownloadFileResult> {
    if (this.disposed) throw new Error('Files capability is disposed')
    if (this.activeSession !== null) throw new Error('A file download is already in progress')
    const url = requiredString(payload, 'url')
    if (!url.startsWith('https://')) throw new Error('url must use https')
    const sha256 = requiredString(payload, 'sha256')
    if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error('Invalid sha256')
    const rawName = typeof payload['fileName'] === 'string'
      ? payload['fileName'] as string
      : this.defaultDownloadFileName(url)
    const fileName = safeDownloadFileName(rawName)
    const filePath = `${this.downloadsDir}/${fileName}`
    let lastPercent = -1
    let tooLarge = false
    let session: rcp.Session | null = null
    try {
      if (!fileIo.accessSync(this.downloadsDir)) fileIo.mkdirSync(this.downloadsDir, true)
      this.removePartialFile(filePath)
      const eventsHandler: rcp.HttpEventsHandler = {
        onDownloadProgress: (totalSize: number, transferredSize: number): void => {
          if (transferredSize > MAX_DOWNLOAD_BYTES) {
            tooLarge = true
            try {
              this.activeSession?.cancel()
            } catch {
              // Preserve the download-size failure.
            }
            return
          }
          if (totalSize <= 0) return
          const percent = Math.min(100, Math.max(0, Math.floor(transferredSize * 100 / totalSize)))
          if (percent === lastPercent) return
          lastPercent = percent
          NativeState.dispatch('capabilityEvent',
            new FilesCapabilityEvent('downloadProgress', new DownloadProgress(percent)))
        },
      }
      const configuration: rcp.SessionConfiguration = {
        requestConfiguration: {
          transfer: {
            autoRedirect: true,
            timeout: {
              connectMs: 10000,
              transferMs: 120000,
            },
          },
          tracing: {
            httpEventsHandler: eventsHandler,
          },
        },
      }
      session = rcp.createSession(configuration)
      this.activeSession = session
      const response = await session.downloadToFile(url, { kind: 'file', file: filePath })
      if (this.disposed) throw new Error('Files capability is disposed')
      if (tooLarge) throw new Error('Download exceeds 256 MiB')
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw new Error(`HTTP ${response.statusCode}`)
      }
      const actualHash = (await hash.hash(filePath, 'sha256')).toLowerCase()
      if (actualHash !== sha256) throw new Error('SHA-256 mismatch')
      return new DownloadFileResult(filePath)
    } catch (error) {
      this.removePartialFile(filePath)
      throw new Error(`Download failed: ${String(error)}`)
    } finally {
      if (this.activeSession === session) this.activeSession = null
      if (session !== null) {
        try {
          session.close()
        } catch {
          // The transfer has already completed or failed.
        }
      }
    }
  }

  private async openFile(payload: Record<string, Object>): Promise<OpenFileResult> {
    const path = this.requireDownloadPath(payload)
    const mimeType = typeof payload['mimeType'] === 'string' ? payload['mimeType'] as string : ''
    const want: Want = {
      action: 'ohos.want.action.viewData',
      entities: ['entity.system.default'],
      uri: fileUri.getUriFromPath(path),
      flags: wantConstant.Flags.FLAG_AUTH_READ_URI_PERMISSION,
    }
    if (mimeType.length > 0) want.type = mimeType
    await this.context.startAbility(want)
    return new OpenFileResult(true)
  }

  private async exportFile(payload: Record<string, Object>): Promise<ExportFileResult> {
    const path = this.requireDownloadPath(payload)
    const separator = path.lastIndexOf('/')
    const rawName = typeof payload['fileName'] === 'string'
      ? payload['fileName'] as string
      : path.substring(separator + 1)
    const fileName = safeDownloadFileName(rawName)
    const uri = await exportFileWithPicker(this.context, path, fileName, true)
    return new ExportFileResult(uri.length > 0, uri)
  }

  private clearDirectory(): ClearDirectoryResult {
    if (fileIo.accessSync(this.downloadsDir)) fileIo.rmdirSync(this.downloadsDir)
    return new ClearDirectoryResult(true)
  }

  private requireDownloadPath(payload: Record<string, Object>): string {
    const path = requiredString(payload, 'path')
    if (!path.startsWith(`${this.downloadsDir}/`) || path.split('/').includes('..')) {
      throw new Error('path must be strictly inside orahako_downloads')
    }
    let exists = false
    try {
      exists = fileIo.accessSync(path)
    } catch {
      // An inaccessible path is not a valid downloadable artifact.
    }
    if (!exists) throw new Error('File not found')
    return path
  }

  private defaultDownloadFileName(url: string): string {
    const path = url.split('?')[0].split('#')[0]
    const separator = path.lastIndexOf('/')
    const fileName = path.substring(separator + 1)
    return fileName.length > 0 ? fileName : `download_${Date.now()}`
  }

  private removePartialFile(path: string): void {
    try {
      if (fileIo.accessSync(path)) fileIo.unlinkSync(path)
    } catch {
      // Cleanup is best-effort and must not hide the original download failure.
    }
  }

  private saveImageToGallery(payload: Record<string, Object>): Object {
    try {
      const mimeType = typeof payload['mimeType'] === 'string' ? payload['mimeType'] as string : 'image/jpeg'
      const extension = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg'
      const fileName = typeof payload['fileName'] === 'string'
        ? safeRelativePath(payload['fileName'] as string)
        : `orahako_${Date.now()}.${extension}`
      const directory = `${this.context.filesDir}/orahako_media/gallery`
      if (!fileIo.accessSync(directory)) fileIo.mkdirSync(directory, true)
      const relativePath = `gallery/${fileName}`
      writeBytes(
        `${this.context.filesDir}/orahako_media/${relativePath}`,
        base64.decodeSync(requiredString(payload, 'base64')),
      )
      return new UriResult(`https://localhost/__orahako_media__/${relativePath}?t=${Date.now()}`)
    } catch (error) {
      throw new Error(String(error))
    }
  }

  private async exportTextFile(payload: Record<string, Object>): Promise<Object> {
    const content = payload['content']
    if (typeof content !== 'string') throw new Error('content is required')
    const rawName = typeof payload['fileName'] === 'string' ? payload['fileName'] as string : ''
    const fileName = safeDownloadFileName(rawName.length > 0 ? rawName : `export_${Date.now()}.txt`)
    const directory = `${this.context.cacheDir}/exports`
    const path = `${directory}/${fileName}`
    try {
      if (!fileIo.accessSync(directory)) fileIo.mkdirSync(directory, true)
      writeBytes(path, util.TextEncoder.create('utf-8').encodeInto(content))
      await exportFileWithPicker(this.context, path, fileName)
      return new ExportTextFileResult(fileName)
    } catch (error) {
      throw new Error(String(error))
    } finally {
      try {
        if (fileIo.accessSync(path)) fileIo.unlinkSync(path)
      } catch {
        // Preserve the export result when temporary-file cleanup fails.
      }
    }
  }
}
