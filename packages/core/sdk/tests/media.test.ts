import { afterEach, describe, expect, it, vi } from "vitest"
import { createMemoryBlobStorage, LocalMediaController } from "@orahako/sdk"

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe("createMemoryBlobStorage", () => {
  it("stores all supported binary inputs with metadata, sorted prefix lists, and usage", async () => {
    const blobs = createMemoryBlobStorage({ quotaBytes: 32, pluginId: "plugin.media" })
    const first = await blobs.put("images/b.png", new TextEncoder().encode("bbb"), {
      type: "image/png",
      custom: { origin: "test", version: 1 },
    })
    await blobs.put("images/a.png", new Blob(["aa"], { type: "image/png" }))
    await blobs.put("notes.txt", new TextEncoder().encode("note").buffer)

    expect(first).toMatchObject({
      key: "images/b.png",
      size: 3,
      type: "image/png",
      custom: { origin: "test", version: 1 },
    })
    expect(await (await blobs.get("images/b.png"))?.text()).toBe("bbb")
    expect((await blobs.list("images/")).map((meta) => meta.key)).toEqual([
      "images/a.png",
      "images/b.png",
    ])
    expect(await blobs.stat("missing")).toBeNull()
    expect(await blobs.usage()).toEqual({ usedBytes: 9, quotaBytes: 32, count: 3 })

    await blobs.delete("images/a.png")
    expect(await blobs.get("images/a.png")).toBeNull()
    await blobs.clear()
    expect(await blobs.usage()).toEqual({ usedBytes: 0, quotaBytes: 32, count: 0 })
  })

  it("enforces non-empty keys and overwrite net-delta quota", async () => {
    const blobs = createMemoryBlobStorage({ quotaBytes: 5, pluginId: "plugin.quota" })
    await expect(blobs.put(" ", new Blob(["x"]))).rejects.toThrow("non-empty")
    await blobs.put("avatar", new Blob(["1234"]))
    await expect(blobs.put("other", new Blob(["12"]))).rejects.toThrow(
      'Blob quota exceeded for plugin "plugin.quota"'
    )
    await blobs.put("avatar", new Blob(["12345"]))
    expect(await blobs.usage()).toMatchObject({ usedBytes: 5, count: 1 })
    await expect(blobs.put("avatar", new Blob(["123456"]))).rejects.toThrow("quota exceeded")
    expect(await (await blobs.get("avatar"))?.text()).toBe("12345")
  })
})

describe("LocalMediaController", () => {
  function mockObjectUrls() {
    const createObjectURL = vi.fn()
    const revokeObjectURL = vi.fn()
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL })
    return { createObjectURL, revokeObjectURL }
  }

  it("saves blobs directly, reloads through blob storage, and revokes replaced URLs", async () => {
    const { createObjectURL, revokeObjectURL } = mockObjectUrls()
    createObjectURL
      .mockReturnValueOnce("blob:first")
      .mockReturnValueOnce("blob:second")
      .mockReturnValueOnce("blob:data-url")
      .mockReturnValueOnce("blob:synced")
    vi.spyOn(Date, "now").mockReturnValue(1700)
    const blobs = createMemoryBlobStorage()
    const put = vi.spyOn(blobs, "put")
    const controller = new LocalMediaController({ blobs, fileKey: "avatar" })
    const first = new Blob(["first"], { type: "image/png" })

    await expect(controller.saveBlob(first)).resolves.toBe("1700")
    expect(put).toHaveBeenNthCalledWith(1, "avatar", first)
    expect(controller.urlSource.getSnapshot()).toBe("blob:first")

    await expect(controller.saveBlob(new Blob(["second"]))).resolves.toBe("1700:1")
    expect(controller.urlSource.getSnapshot()).toBe("blob:second")
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:first")

    await controller.saveDataUrl("data:text/plain;base64,aGk=")
    expect(controller.urlSource.getSnapshot()).toBe("blob:data-url")
    expect(await (await blobs.get("avatar"))?.text()).toBe("hi")

    await blobs.put("avatar", new Blob(["fresh"]))
    await controller.syncToken("fresh-token")
    expect(controller.urlSource.getSnapshot()).toBe("blob:synced")
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:data-url")

    await controller.remove()
    expect(controller.urlSource.getSnapshot()).toBeNull()
    expect(await blobs.get("avatar")).toBeNull()
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:synced")
    controller.dispose()
  })

  it("uses a data URL only when ObjectURL creation is unavailable", async () => {
    vi.stubGlobal("URL", { revokeObjectURL: vi.fn() })
    const blobs = createMemoryBlobStorage()
    const controller = new LocalMediaController({ blobs, fileKey: "note" })

    await controller.saveDataUrl("data:text/plain,hello")
    expect(controller.urlSource.getSnapshot()).toBe("data:text/plain;base64,aGVsbG8=")
    controller.dispose()
  })
})
