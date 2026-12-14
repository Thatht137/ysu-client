import { isRenderableMediaUrl, LocalMediaController, type PluginBlobStorage } from "@orahako/sdk"

const BG_KEY = "background-image.jpg"

export function isRenderableBackgroundUrl(value: string): boolean {
  return isRenderableMediaUrl(value)
}

export interface BackgroundMediaOptions {
  readonly blobs: PluginBlobStorage
  readonly fileKey?: string
}

export class BackgroundMediaController extends LocalMediaController {
  constructor(options: BackgroundMediaOptions) {
    super({ blobs: options.blobs, fileKey: options.fileKey ?? BG_KEY })
  }
}
