import { common } from '@kit.AbilityKit'
import { webview } from '@kit.ArkWeb'
import { fileIo } from '@kit.CoreFileKit'
import { hilog } from '@kit.PerformanceAnalysisKit'
import { exportFileWithPicker, safeDownloadFileName } from './capabilities/FileExporter'

export class WebDownloadHandler {
  private readonly context: common.UIAbilityContext
  private readonly downloads: Map<string, string> = new Map()
  private readonly delegate: webview.WebDownloadDelegate = new webview.WebDownloadDelegate()

  constructor(context: common.UIAbilityContext) {
    this.context = context
    this.delegate.onBeforeDownload((item: webview.WebDownloadItem) => this.beforeDownload(item))
    this.delegate.onDownloadFinish((item: webview.WebDownloadItem) => {
      this.finishDownload(item).catch((error: Error) => {
        hilog.error(0x0000, 'OrahakoDownload', 'Unable to export download: %{public}s', error.message)
      })
    })
    this.delegate.onDownloadFailed((item: webview.WebDownloadItem) => {
      this.removeDownload(item.getGuid())
    })
  }

  attach(controller: webview.WebviewController): void {
    try {
      controller.setDownloadDelegate(this.delegate)
    } catch (error) {
      throw new Error(String(error))
    }
  }

  dispose(): void {
    for (const path of this.downloads.values()) {
      try {
        if (fileIo.accessSync(path)) fileIo.unlinkSync(path)
      } catch {
        // A completed download may already have removed its cache entry.
      }
    }
    this.downloads.clear()
  }

  private beforeDownload(item: webview.WebDownloadItem): void {
    try {
      const fileName = safeDownloadFileName(item.getSuggestedFileName())
      const directory = `${this.context.cacheDir}/downloads`
      fileIo.mkdirSync(directory, true)
      const path = `${directory}/${Date.now()}_${fileName}`
      this.downloads.set(item.getGuid(), path)
      item.start(path)
    } catch (error) {
      this.removeDownload(item.getGuid())
      hilog.error(0x0000, 'OrahakoDownload', 'Unable to start download: %{public}s', String(error))
    }
  }

  private async finishDownload(item: webview.WebDownloadItem): Promise<void> {
    const guid = item.getGuid()
    const path = this.downloads.get(guid) ?? item.getFullPath()
    try {
      await exportFileWithPicker(this.context, path, safeDownloadFileName(item.getSuggestedFileName()))
    } finally {
      this.removeDownload(guid)
    }
  }

  private removeDownload(guid: string): void {
    const path = this.downloads.get(guid)
    this.downloads.delete(guid)
    if (!path) return
    try {
      if (fileIo.accessSync(path)) fileIo.unlinkSync(path)
    } catch {
      // The WebView may still own a failed or cancelled temporary download.
    }
  }
}
