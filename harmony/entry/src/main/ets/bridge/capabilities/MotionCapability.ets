import { common } from '@kit.AbilityKit'
import { sensor } from '@kit.SensorServiceKit'
import { NativeState } from '../NativeState'
import { CapabilityDescriptor, NativeCapability, NativeCapabilityLifecycle } from './NativeCapability'

const CAPABILITY_ID: string = 'native.motion'
const SAMPLE_EVENT: string = 'sample'
const MIN_INTERVAL_MS: number = 16
const MAX_INTERVAL_MS: number = 1000
const DEFAULT_INTERVAL_MS: number = 20

class MotionCapabilitiesResult {
  readonly hasGyroscope: boolean
  readonly hasAccelerometer: boolean
  readonly hasGameRotationVector: boolean = false
  readonly minIntervalMs: number = MIN_INTERVAL_MS
  readonly maxIntervalMs: number = MAX_INTERVAL_MS
  readonly defaultIntervalMs: number = DEFAULT_INTERVAL_MS

  constructor(hasGyroscope: boolean, hasAccelerometer: boolean) {
    this.hasGyroscope = hasGyroscope
    this.hasAccelerometer = hasAccelerometer
  }
}

class MotionStartResult {
  readonly active: boolean
  readonly paused: boolean
  readonly intervalMs: number
  readonly sensors: Array<string>

  constructor(active: boolean, paused: boolean, intervalMs: number, sensors: Array<string>) {
    this.active = active
    this.paused = paused
    this.intervalMs = intervalMs
    this.sensors = sensors
  }
}

class MotionStopResult {
  readonly active: boolean = false
}

class MotionSample {
  readonly sensor: string
  readonly timestamp: number
  readonly x: number
  readonly y: number
  readonly z: number

  constructor(sensorName: string, timestamp: number, x: number, y: number, z: number) {
    this.sensor = sensorName
    this.timestamp = timestamp
    this.x = x
    this.y = y
    this.z = z
  }
}

class CapabilityEvent {
  readonly capabilityId: string
  readonly event: string
  readonly data: Object

  constructor(capabilityId: string, event: string, data: Object) {
    this.capabilityId = capabilityId
    this.event = event
    this.data = data
  }
}

export class MotionCapability implements NativeCapability, NativeCapabilityLifecycle {
  readonly descriptor: CapabilityDescriptor = {
    id: CAPABILITY_ID,
    version: 1,
    methods: ['getCapabilities', 'start', 'stop'],
  }

  private desiredActive: boolean = false
  private desiredSensors: Array<string> = []
  private desiredIntervalMs: number = DEFAULT_INTERVAL_MS
  private paused: boolean = false
  private disposed: boolean = false
  private generation: number = 0
  private accelerometerCallback: ((response: sensor.AccelerometerResponse) => void) | null = null
  private gyroscopeCallback: ((response: sensor.GyroscopeResponse) => void) | null = null

  constructor(_context: common.UIAbilityContext) {}

  async invoke(method: string, payload: Record<string, Object>): Promise<Object> {
    if (method === 'getCapabilities') return this.getCapabilities()
    if (method === 'start') return this.start(payload)
    if (method === 'stop') return this.stop()
    throw new Error(`Unsupported native.motion method: ${method}`)
  }

  onBackground(): void {
    if (this.disposed || this.paused) return
    this.paused = true
    this.generation++
    this.unsubscribe()
  }

  onForeground(): void {
    if (this.disposed || !this.paused) return
    this.paused = false
    if (!this.desiredActive || this.desiredSensors.length === 0) return

    const token = ++this.generation
    const started = this.subscribe(this.desiredSensors, this.desiredIntervalMs, token)
    if (started.length === 0 && token === this.generation) {
      this.desiredActive = false
      this.desiredSensors = []
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.desiredActive = false
    this.desiredSensors = []
    this.generation++
    this.unsubscribe()
  }

  private getCapabilities(): MotionCapabilitiesResult {
    return new MotionCapabilitiesResult(
      this.hasSensor(sensor.SensorId.GYROSCOPE),
      this.hasSensor(sensor.SensorId.ACCELEROMETER),
    )
  }

  private hasSensor(id: sensor.SensorId): boolean {
    try {
      sensor.getSingleSensorSync(id)
      return true
    } catch {
      return false
    }
  }

  private start(payload: Record<string, Object>): MotionStartResult {
    if (this.disposed) throw new Error('Motion capability has been disposed')
    const requested = this.parseSensors(payload)
    const intervalMs = this.parseIntervalMs(payload)

    const token = ++this.generation
    this.unsubscribe()
    this.desiredActive = true
    this.desiredIntervalMs = intervalMs

    const available = requested.filter((name) => this.isAvailable(name))
    this.desiredSensors = available
    if (available.length === 0) {
      this.desiredActive = false
      throw new Error('Requested motion sensors are unavailable')
    }

    if (this.paused) return new MotionStartResult(false, true, intervalMs, available)

    const started = this.subscribe(available, intervalMs, token)
    if (started.length === 0) {
      if (token === this.generation) {
        this.desiredActive = false
        this.desiredSensors = []
      }
      throw new Error('Requested motion sensors are unavailable')
    }
    return new MotionStartResult(true, false, intervalMs, started)
  }

  private stop(): MotionStopResult {
    this.desiredActive = false
    this.desiredSensors = []
    this.generation++
    this.unsubscribe()
    return new MotionStopResult()
  }

  private parseSensors(payload: Record<string, Object>): Array<string> {
    const raw = payload['sensors']
    if (raw === undefined) return ['gyroscope']
    if (!Array.isArray(raw)) throw new Error('sensors must be a non-empty list of sensor names')
    const items = raw as Array<Object>
    if (items.length === 0) throw new Error('sensors must be a non-empty list of sensor names')

    const parsed: Set<string> = new Set()
    for (const item of items) {
      if (typeof item !== 'string') throw new Error('Unknown motion sensor')
      if (item !== 'gyroscope' && item !== 'accelerometer' && item !== 'gameRotationVector') {
        throw new Error(`Unknown motion sensor: ${item}`)
      }
      parsed.add(item)
    }
    return Array.from(parsed)
  }

  private parseIntervalMs(payload: Record<string, Object>): number {
    const raw = payload['intervalMs']
    if (raw === undefined) return DEFAULT_INTERVAL_MS
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) {
      throw new Error('intervalMs must be a positive number')
    }
    return Math.min(MAX_INTERVAL_MS, Math.max(MIN_INTERVAL_MS, Math.floor(raw)))
  }

  private isAvailable(name: string): boolean {
    if (name === 'gyroscope') return this.hasSensor(sensor.SensorId.GYROSCOPE)
    if (name === 'accelerometer') return this.hasSensor(sensor.SensorId.ACCELEROMETER)
    return false
  }

  private subscribe(sensors: Array<string>, intervalMs: number, token: number): Array<string> {
    const started: Array<string> = []
    const options: sensor.Options = { interval: intervalMs * 1000000 }
    for (const name of sensors) {
      if (name === 'accelerometer') {
        const callback = (response: sensor.AccelerometerResponse): void => {
          this.emitSample(name, token, response.timestamp, response.x, response.y, response.z)
        }
        try {
          sensor.on(sensor.SensorId.ACCELEROMETER, callback, options)
          this.accelerometerCallback = callback
          started.push(name)
        } catch {
          // Keep any other requested channels that can be subscribed.
        }
      } else if (name === 'gyroscope') {
        const callback = (response: sensor.GyroscopeResponse): void => {
          this.emitSample(name, token, response.timestamp, response.x, response.y, response.z)
        }
        try {
          sensor.on(sensor.SensorId.GYROSCOPE, callback, options)
          this.gyroscopeCallback = callback
          started.push(name)
        } catch {
          // Keep any other requested channels that can be subscribed.
        }
      }
    }
    return started
  }

  private emitSample(
    sensorName: string,
    token: number,
    timestampNs: number,
    x: number,
    y: number,
    z: number,
  ): void {
    if (this.disposed || this.paused || !this.desiredActive || token !== this.generation) return
    const sample = new MotionSample(sensorName, Math.floor(timestampNs / 1000000), x, y, z)
    NativeState.dispatch('capabilityEvent', new CapabilityEvent(CAPABILITY_ID, SAMPLE_EVENT, sample))
  }

  private unsubscribe(): void {
    const accelerometer = this.accelerometerCallback
    this.accelerometerCallback = null
    if (accelerometer) {
      try {
        sensor.off(sensor.SensorId.ACCELEROMETER, accelerometer)
      } catch {
        // Continue releasing the other channel.
      }
    }

    const gyroscope = this.gyroscopeCallback
    this.gyroscopeCallback = null
    if (gyroscope) {
      try {
        sensor.off(sensor.SensorId.GYROSCOPE, gyroscope)
      } catch {
        // The callback is already stale and cannot emit after this generation.
      }
    }
  }
}
