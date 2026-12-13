import { common } from '@kit.AbilityKit'
import { fileIo } from '@kit.CoreFileKit'
import { util } from '@kit.ArkTS'
import { CapabilityDescriptor, NativeCapability, requiredString, writeBytes } from './NativeCapability'
import { exportFileWithPicker, safeDownloadFileName } from './FileExporter'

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
    methods: ['saveImageToGallery', 'exportTextFile'],
  }

  private readonly context: common.UIAbilityContext

  constructor(context: common.UIAbilityContext) {
    this.context = context
  }

  async invoke(method: string, payload: Record<string, Object>): Promise<Object> {
    if (method === 'saveImageToGallery') return this.saveImageToGallery(payload)
    if (method === 'exportTextFile') return this.exportTextFile(payload)
    throw new Error(`Unsupported native.files method: ${method}`)
  }

  private saveImageToGallery(payload: Record<string, Object>): Object {
    try {
      const mimeType = typeof payload['mimeType'] === 'string' ? payload['mimeType'] as string : 'image/jpeg'
      const extension = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg'
      const fileName = typeof payload['fileName'] === 'string'
        ? safeRelativePath(payload['fileName'] as string)
        : `orahako_${Date.now()}.${extension}`
      const directory = `${this.context.filesDir}/orahako_media/gallery`
      fileIo.mkdirSync(directory, true)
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
      fileIo.mkdirSync(directory, true)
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
