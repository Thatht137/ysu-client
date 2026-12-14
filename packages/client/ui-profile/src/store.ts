import { defineStore } from "@orahako/sdk"

export interface ProfileStoreState {
  readonly avatarToken: string
  readonly displayName: string
  readonly collapsedGroups: Readonly<Record<string, boolean>>
  readonly pinnedNavIds: readonly string[]
}

export const profileStore = defineStore({
  init: (): ProfileStoreState => ({
    avatarToken: "",
    displayName: "",
    collapsedGroups: {},
    pinnedNavIds: [],
  }),
  persist: {
    key: "profile",
    mode: "local",
    version: 1,
  },
  actions: {
    setAvatarToken(ctx, avatarToken: string) {
      ctx.set((prev) => ({ ...prev, avatarToken }))
    },
    setDisplayName(ctx, displayName: string) {
      ctx.set((prev) => ({ ...prev, displayName: displayName.trim() }))
    },
    toggleGroupCollapsed(ctx, groupId: string) {
      if (!groupId) return
      ctx.set((prev) => {
        const nextCollapsed = { ...prev.collapsedGroups }
        if (nextCollapsed[groupId]) {
          delete nextCollapsed[groupId]
        } else {
          nextCollapsed[groupId] = true
        }
        return { ...prev, collapsedGroups: nextCollapsed }
      })
    },
    togglePinnedNav(ctx, navId: string) {
      if (!navId) return
      ctx.set((prev) => {
        const exists = prev.pinnedNavIds.includes(navId)
        return {
          ...prev,
          pinnedNavIds: exists
            ? prev.pinnedNavIds.filter((id) => id !== navId)
            : [...prev.pinnedNavIds, navId],
        }
      })
    },
    reset(ctx) {
      ctx.reset()
    },
  },
})

export type ProfileStoreDefinition = typeof profileStore
export type ProfileStoreInstance = ReturnType<typeof profileStore.create>
