import { isRenderableMediaUrl, LocalMediaController, type PluginBlobStorage } from "@orahako/sdk"

const AVATAR_KEY = "avatar-image.jpg"

export { isRenderableMediaUrl }

export interface AvatarMediaOptions {
  readonly blobs: PluginBlobStorage
}

export class AvatarMediaController extends LocalMediaController {
  constructor(options: AvatarMediaOptions) {
    super({ blobs: options.blobs, fileKey: AVATAR_KEY })
  }
}
