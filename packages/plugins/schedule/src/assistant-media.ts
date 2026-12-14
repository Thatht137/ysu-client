import { LocalMediaController, type ObservableSource, type PluginBlobStorage } from "@orahako/sdk"

const ASSISTANT_KEY = "widget-assistant"

/** Persists the custom schedule widget assistant media in manifest-scoped blob storage. */
export class AssistantMediaController {
  readonly urlSource: ObservableSource<string | null>
  private readonly controller: LocalMediaController

  constructor(blobs: PluginBlobStorage) {
    this.controller = new LocalMediaController({ blobs, fileKey: ASSISTANT_KEY })
    this.urlSource = this.controller.urlSource
  }

  save(blob: Blob): Promise<string> {
    return this.controller.saveBlob(blob)
  }

  remove(): Promise<void> {
    return this.controller.remove()
  }

  syncToken(token: string, options?: { readonly force?: boolean }): Promise<void> {
    return this.controller.syncToken(token, options)
  }

  dispose(): void {
    this.controller.dispose()
  }
}
