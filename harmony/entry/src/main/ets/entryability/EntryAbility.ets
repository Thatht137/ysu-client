import { AbilityConstant, UIAbility, Want } from '@kit.AbilityKit'
import { window } from '@kit.ArkUI'
import { BusinessError } from '@kit.BasicServicesKit'
import { webview } from '@kit.ArkWeb'
import { AppStateEvent, NativeState, UrlOpenEvent } from '../bridge/NativeState'

export default class EntryAbility extends UIAbility {
  private readonly onAvoidAreaChange = (options: window.AvoidAreaOptions): void => {
    this.updateSafeArea()
  }

  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    NativeState.launchUrl = this.deepLink(want)
    webview.WebviewController.customizeSchemes([{
      schemeName: 'https',
      isSupportCORS: true,
      isSupportFetch: true,
      isStandard: true,
    }], true)
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    const mainWindow = windowStage.getMainWindowSync()
    NativeState.mainWindow = mainWindow
    mainWindow.setWindowLayoutFullScreen(true).then(() => {
      this.updateSafeArea()
    }).catch((error: BusinessError) => {
      console.error(`Unable to enable full-screen layout: ${error.code} ${error.message}`)
    })
    mainWindow.on('avoidAreaChange', this.onAvoidAreaChange)
    windowStage.loadContent('pages/Index', (error: BusinessError) => {
      if (error.code) {
        console.error(`Unable to load Orahako: ${error.code} ${error.message}`)
      }
    })
  }

  onWindowStageDestroy(): void {
    NativeState.mainWindow?.off('avoidAreaChange', this.onAvoidAreaChange)
    NativeState.mainWindow = null
    NativeState.controller = null
  }

  onDestroy(): void {
    NativeState.capabilityLifecycle?.dispose()
  }

  onNewWant(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    const url = this.deepLink(want)
    if (url.length > 0) NativeState.dispatch('appUrlOpen', new UrlOpenEvent(url))
  }

  onForeground(): void {
    NativeState.capabilityLifecycle?.onForeground()
    NativeState.dispatch('appStateChange', new AppStateEvent(true))
  }

  onBackground(): void {
    NativeState.capabilityLifecycle?.onBackground()
    NativeState.dispatch('appStateChange', new AppStateEvent(false))
  }

  private deepLink(want: Want): string {
    const params = want.parameters?.['params']
    if (typeof params === 'string') {
      try {
        const parsed = JSON.parse(params) as Record<string, Object>
        const deepLink = parsed['deepLink']
        if (typeof deepLink === 'string' && deepLink.length > 0) return deepLink
      } catch (_) {
        // Fall through to the regular URI deep link.
      }
    }
    return want.uri ?? ''
  }

  private updateSafeArea(): void {
    const mainWindow = NativeState.mainWindow
    if (!mainWindow) return
    try {
      const system = mainWindow.getWindowAvoidArea(window.AvoidAreaType.TYPE_SYSTEM)
      const indicator = mainWindow.getWindowAvoidArea(window.AvoidAreaType.TYPE_NAVIGATION_INDICATOR)
      NativeState.safeArea = {
        top: Math.round(px2vp(system.topRect.height)),
        right: Math.round(px2vp(system.rightRect.width)),
        bottom: Math.round(Math.max(px2vp(system.bottomRect.height), px2vp(indicator.bottomRect.height))),
        left: Math.round(px2vp(system.leftRect.width)),
      }
      NativeState.applySafeArea()
    } catch (error) {
      const businessError = error as BusinessError
      console.error(`Unable to read safe area: ${businessError.code} ${businessError.message}`)
    }
  }
}
