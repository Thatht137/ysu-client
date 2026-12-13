import { abilityAccessCtrl, common, Permissions } from '@kit.AbilityKit'
import { geoLocationManager } from '@kit.LocationKit'
import { CapabilityDescriptor, NativeCapability } from './NativeCapability'

const LOCATION_PERMISSIONS: Array<Permissions> = [
  'ohos.permission.APPROXIMATELY_LOCATION',
  'ohos.permission.LOCATION',
]

const DEFAULT_TIMEOUT_MS: number = 15000
const MIN_TIMEOUT_MS: number = 1000
const MAX_TIMEOUT_MS: number = 120000
const DEFAULT_MAXIMUM_AGE_MS: number = 0
const MAX_MAXIMUM_AGE_MS: number = 86400000

class PermissionResult {
  readonly granted: boolean

  constructor(granted: boolean) {
    this.granted = granted
  }
}

class PositionCoordinates {
  readonly latitude: number
  readonly longitude: number
  readonly accuracy: number
  readonly altitude?: number
  readonly altitudeAccuracy?: number
  readonly heading?: number
  readonly speed?: number

  constructor(location: geoLocationManager.Location) {
    this.latitude = location.latitude
    this.longitude = location.longitude
    this.accuracy = Number.isFinite(location.accuracy) ? location.accuracy : 0
    if (Number.isFinite(location.altitude)) this.altitude = location.altitude
    if (location.altitudeAccuracy !== undefined && Number.isFinite(location.altitudeAccuracy)) {
      this.altitudeAccuracy = location.altitudeAccuracy
    }
    if (Number.isFinite(location.direction)) this.heading = location.direction
    if (Number.isFinite(location.speed)) this.speed = location.speed
  }
}

class PositionResult {
  readonly coords: PositionCoordinates
  readonly timestamp: number

  constructor(location: geoLocationManager.Location) {
    this.coords = new PositionCoordinates(location)
    this.timestamp = Number.isFinite(location.timeStamp) && location.timeStamp > 0
      ? location.timeStamp
      : Date.now()
  }
}

interface PositionOptions {
  timeoutMs: number
  maximumAgeMs: number
  highAccuracy: boolean
}

export class GeolocationCapability implements NativeCapability {
  readonly descriptor: CapabilityDescriptor = {
    id: 'native.geolocation',
    version: 1,
    methods: ['checkPermissions', 'requestPermissions', 'getCurrentPosition'],
  }

  private readonly context: common.UIAbilityContext
  private readonly atManager: abilityAccessCtrl.AtManager = abilityAccessCtrl.createAtManager()

  constructor(context: common.UIAbilityContext) {
    this.context = context
  }

  async invoke(method: string, payload: Record<string, Object>): Promise<Object> {
    if (method === 'checkPermissions') return this.checkPermissions()
    if (method === 'requestPermissions') return this.requestPermissions()
    if (method === 'getCurrentPosition') return this.getCurrentPosition(payload)
    throw new Error(`Unsupported native.geolocation method: ${method}`)
  }

  private checkPermissions(): PermissionResult {
    return new PermissionResult(this.hasLocationPermission())
  }

  private async requestPermissions(): Promise<PermissionResult> {
    if (this.hasLocationPermission()) return new PermissionResult(true)
    try {
      await this.atManager.requestPermissionsFromUser(this.context, LOCATION_PERMISSIONS)
    } catch {
      return new PermissionResult(false)
    }
    return this.checkPermissions()
  }

  private hasLocationPermission(): boolean {
    try {
      const tokenId = this.context.applicationInfo.accessTokenId
      for (const permission of LOCATION_PERMISSIONS) {
        if (this.atManager.checkAccessTokenSync(tokenId, permission) === abilityAccessCtrl.GrantStatus.PERMISSION_GRANTED) {
          return true
        }
      }
      return false
    } catch {
      return false
    }
  }

  private async getCurrentPosition(payload: Record<string, Object>): Promise<PositionResult> {
    if (canIUse('SystemCapability.Location.Location.Core')) {
      try {
        if (!this.hasLocationPermission()) {
          const permission = await this.requestPermissions()
          if (!permission.granted) throw new Error('Location permission denied')
        }

        // @SuppressWarnings syscap
        if (!geoLocationManager.isLocationEnabled()) {
          throw new Error('Location unavailable: location services are disabled')
        }

        const options = this.positionOptions(payload)
        if (options.maximumAgeMs > 0) {
          try {
            // @SuppressWarnings syscap
            const cached = geoLocationManager.getLastLocation()
            const age = Date.now() - cached.timeStamp
            if (age >= 0 && age <= options.maximumAgeMs) return new PositionResult(cached)
          } catch {
            // A missing or inaccessible cached fix falls through to a fresh request.
          }
        }

        // @SuppressWarnings syscap
        const priority = options.highAccuracy
          ? geoLocationManager.LocationRequestPriority.ACCURACY
          : geoLocationManager.LocationRequestPriority.LOW_POWER
        // @SuppressWarnings syscap
        const scenario = geoLocationManager.LocationRequestScenario.UNSET
        const request: geoLocationManager.CurrentLocationRequest = {
          priority,
          scenario,
          timeoutMs: options.timeoutMs,
        }
        // @SuppressWarnings syscap
        const location = await geoLocationManager.getCurrentLocation(request)
        return new PositionResult(location)
      } catch (error) {
        throw new Error(String(error))
      }
    }
    throw new Error('Location is unavailable on this device')
  }

  private positionOptions(payload: Record<string, Object>): PositionOptions {
    const rawTimeout = payload['timeout']
    const timeoutMs = typeof rawTimeout === 'number' && Number.isFinite(rawTimeout) && rawTimeout > 0
      ? Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, Math.floor(rawTimeout)))
      : DEFAULT_TIMEOUT_MS
    const rawMaximumAge = payload['maximumAge']
    const maximumAgeMs = typeof rawMaximumAge === 'number' && Number.isFinite(rawMaximumAge)
      ? Math.min(MAX_MAXIMUM_AGE_MS, Math.max(DEFAULT_MAXIMUM_AGE_MS, Math.floor(rawMaximumAge)))
      : DEFAULT_MAXIMUM_AGE_MS
    return {
      timeoutMs,
      maximumAgeMs,
      highAccuracy: payload['enableHighAccuracy'] === true,
    }
  }
}
