import { common } from '@kit.AbilityKit'
import { webview } from '@kit.ArkWeb'
import { window } from '@kit.ArkUI'
import type { NativeCapabilityLifecycle } from './capabilities/NativeCapability'

export interface SafeAreaInsets {
  top: number
  right: number
  bottom: number
  left: number
}

export class UrlOpenEvent {
  readonly url: string

  constructor(url: string) {
    this.url = url
  }
}

export class AppStateEvent {
  readonly isActive: boolean

  constructor(isActive: boolean) {
    this.isActive = isActive
  }
}

export class BackButtonEvent {
  readonly canGoBack: boolean

  constructor(canGoBack: boolean) {
    this.canGoBack = canGoBack
  }
}

export class NativeState {
  static abilityContext: common.UIAbilityContext | null = null
  static webBundleDir: string | null = null
  static controller: webview.WebviewController | null = null
  static mainWindow: window.Window | null = null
  static launchUrl: string = ''
  static safeArea: SafeAreaInsets = { top: 0, right: 0, bottom: 0, left: 0 }
  static capabilityLifecycle: NativeCapabilityLifecycle | null = null
  static documentGeneration: number = 0

  static dispatch(eventName: string, payload: Object): void {
    const controller = NativeState.controller
    if (!controller) return
    const payloadJson = JSON.stringify(payload)
    const script = `globalThis.__ORAHAKO_HARMONY_DISPATCH__?.(${JSON.stringify(eventName)}, ${JSON.stringify(payloadJson)})`
    try {
      controller.runJavaScript(script).catch(() => {})
    } catch {
      // Ignore when the WebView controller is not yet attached or already detached.
    }
  }

  static resolveCall(
    callId: number,
    ok: boolean,
    payload: string,
    expectedGeneration?: number,
  ): void {
    if (expectedGeneration !== undefined && expectedGeneration !== NativeState.documentGeneration) {
      return
    }
    const controller = NativeState.controller
    if (!controller) return
    const script = `globalThis.__ORAHAKO_HARMONY_RESOLVE__?.(${callId}, ${ok ? 'true' : 'false'}, ${JSON.stringify(payload)})`
    try {
      controller.runJavaScript(script).catch(() => {})
    } catch {
      // Ignore when the WebView controller is not yet attached or already detached.
    }
  }

  static reloadWebView(): void {
    NativeState.documentGeneration += 1
    try {
      NativeState.controller?.loadUrl('https://localhost/')
    } catch {
      // Ignore when the WebView controller is not yet attached or already detached.
    }
  }

  static applySafeArea(): void {
    const controller = NativeState.controller
    if (!controller) return
    const area = NativeState.safeArea
    const script = `try { const s = document.documentElement.style; s.setProperty('--safe-area-inset-top', '${area.top}px'); s.setProperty('--safe-area-inset-right', '${area.right}px'); s.setProperty('--safe-area-inset-bottom', '${area.bottom}px'); s.setProperty('--safe-area-inset-left', '${area.left}px'); } catch {}`
    try {
      controller.runJavaScript(script).catch(() => {})
    } catch {
      // Ignore when the WebView controller is not yet attached or already detached.
    }
  }
}
