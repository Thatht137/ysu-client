import * as React from "react"

export type SaveImageHandler = (image: Blob, fileName?: string) => Promise<void>
export type FetchImageHandler = (url: string) => Promise<Blob>

export interface ImageSaveContextValue {
  readonly saveImage: SaveImageHandler | null
  readonly fetchImage: FetchImageHandler | null
}

const EMPTY_IMAGE_SAVE_CONTEXT: ImageSaveContextValue = {
  saveImage: null,
  fetchImage: null,
}

const ImageSaveContext = React.createContext<ImageSaveContextValue>(EMPTY_IMAGE_SAVE_CONTEXT)

export interface ImageSaveProviderProps {
  readonly saveImage?: SaveImageHandler
  readonly fetchImage?: FetchImageHandler
  readonly children: React.ReactNode
}

export function ImageSaveProvider({ saveImage, fetchImage, children }: ImageSaveProviderProps) {
  const value = React.useMemo<ImageSaveContextValue>(
    () => ({
      saveImage: saveImage ?? null,
      fetchImage: fetchImage ?? null,
    }),
    [fetchImage, saveImage]
  )
  return <ImageSaveContext.Provider value={value}>{children}</ImageSaveContext.Provider>
}

export function useImageSave(): ImageSaveContextValue {
  return React.useContext(ImageSaveContext)
}

export function useSaveImage(): SaveImageHandler | null {
  return React.useContext(ImageSaveContext).saveImage
}
