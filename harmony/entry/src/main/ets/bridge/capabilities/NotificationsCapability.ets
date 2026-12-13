import { common, Want, wantAgent } from '@kit.AbilityKit'
import { deviceInfo } from '@kit.BasicServicesKit'
import { notificationManager } from '@kit.NotificationKit'
import { NativeCapability, CapabilityDescriptor, optionalString } from './NativeCapability'

let nextNotificationId = 50_000

class GrantedResult {
  readonly granted: boolean

  constructor(granted: boolean) {
    this.granted = granted
  }
}

class IgnoredResult {
  readonly ignored: boolean

  constructor(ignored: boolean) {
    this.ignored = ignored
  }
}

class OpenedResult {
  readonly opened: boolean

  constructor(opened: boolean) {
    this.opened = opened
  }
}

class ChannelResult {
  readonly id: string
  readonly created: boolean

  constructor(id: string, created: boolean) {
    this.id = id
    this.created = created
  }
}

class ChannelsResult {
  readonly channels: Array<Object>

  constructor(channels: Array<Object>) {
    this.channels = channels
  }
}

class ChannelStatus {
  readonly id: string
  readonly exists: boolean
  readonly name: string | null
  readonly importance: number | null
  readonly soundEnabled: boolean | null
  readonly vibrationEnabled: boolean | null
  readonly showBadge: boolean | null
  readonly lockscreenVisibility: number | null
  readonly blocked: boolean

  constructor(id: string, exists: boolean, name: string | null, importance: number | null,
    soundEnabled: boolean | null, vibrationEnabled: boolean | null, showBadge: boolean | null,
    lockscreenVisibility: number | null, blocked: boolean) {
    this.id = id
    this.exists = exists
    this.name = name
    this.importance = importance
    this.soundEnabled = soundEnabled
    this.vibrationEnabled = vibrationEnabled
    this.showBadge = showBadge
    this.lockscreenVisibility = lockscreenVisibility
    this.blocked = blocked
  }
}

class PostedResult {
  readonly id: number
  readonly tag: string | null
  readonly posted: boolean = true

  constructor(id: number, tag: string | null) {
    this.id = id
    this.tag = tag
  }
}

class CancelledResult {
  readonly cancelled: number | boolean

  constructor(cancelled: number | boolean) {
    this.cancelled = cancelled
  }
}

class ChannelSpec {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly importance: number
  readonly sound: boolean
  readonly vibration: boolean
  readonly showBadge: boolean
  readonly slotType: notificationManager.SlotType

  constructor(id: string, name: string, description: string, importance: number, sound: boolean,
    vibration: boolean, showBadge: boolean) {
    this.id = id
    this.name = name
    this.description = description
    this.importance = importance
    this.sound = sound
    this.vibration = vibration
    this.showBadge = showBadge
    this.slotType = slotTypeFor(importance, sound)
  }
}

function slotTypeFor(importance: number, sound: boolean): notificationManager.SlotType {
  if (!sound || importance <= 2) return notificationManager.SlotType.CONTENT_INFORMATION
  return notificationManager.SlotType.SERVICE_INFORMATION
}

function importanceOf(value: Object | undefined): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value)
  if (typeof value !== 'string') return 3
  switch (value.toLowerCase()) {
    case 'none':
    case 'min':
      return 1
    case 'low':
      return 2
    case 'high':
      return 4
    case 'max':
      return 5
    default:
      return 3
  }
}

function priorityOf(value: Object | undefined): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value)
  if (typeof value !== 'string') return 3
  switch (value.toLowerCase()) {
    case 'min':
      return 1
    case 'low':
      return 2
    case 'high':
      return 4
    case 'max':
      return 5
    default:
      return 3
  }
}

function booleanValue(payload: Record<string, Object>, key: string, defaultValue: boolean): boolean {
  const value = payload[key]
  return typeof value === 'boolean' ? value : defaultValue
}

function notificationId(payload: Record<string, Object>): number | undefined {
  const value = payload['id']
  return typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : undefined
}

function parseChannelSpec(payload: Record<string, Object>): ChannelSpec | null {
  const id = optionalString(payload, 'id') ?? optionalString(payload, 'channelId')
  const name = optionalString(payload, 'name')
  if (!id || !name) return null
  const description = typeof payload['description'] === 'string' ? payload['description'] as string : ''
  return new ChannelSpec(id, name, description, importanceOf(payload['importance']),
    booleanValue(payload, 'sound', true), booleanValue(payload, 'vibration', true),
    booleanValue(payload, 'showBadge', true))
}

function missingChannelStatus(id: string): ChannelStatus {
  return new ChannelStatus(id, false, null, null, null, null, null, null, false)
}

function notificationKey(id: number, tag: string | undefined): string {
  return `${id}:${tag ?? ''}`
}

export class NotificationsCapability implements NativeCapability {
  readonly descriptor: CapabilityDescriptor = {
    id: 'notifications.core',
    version: 1,
    methods: [
      'checkPermissions',
      'requestPermissions',
      'checkExactAlarmPermission',
      'requestExactAlarmPermission',
      'checkBatteryOptimization',
      'requestIgnoreBatteryOptimization',
      'openAutoStartSettings',
      'openNotificationSettings',
      'ensureChannel',
      'ensureChannels',
      'getChannelStatus',
      'post',
      'cancel',
      'cancelAll',
    ],
  }

  private readonly context: common.UIAbilityContext
  // Harmony slots are type-scoped; retain the Android channel IDs over their SlotType mappings.
  private readonly channels: Map<string, ChannelSpec> = new Map()
  private readonly posted: Map<string, string> = new Map()

  constructor(context: common.UIAbilityContext) {
    this.context = context
  }

  async invoke(method: string, payload: Record<string, Object>): Promise<Object> {
    try {
      switch (method) {
        case 'checkPermissions':
          return new GrantedResult(await notificationManager.isNotificationEnabled())
        case 'requestPermissions':
          try {
            await notificationManager.requestEnableNotification(this.context)
          } catch (_) {
            // Denial and an already-visible system prompt both leave the current state authoritative.
          }
          return new GrantedResult(await notificationManager.isNotificationEnabled())
        case 'checkExactAlarmPermission':
        case 'requestExactAlarmPermission':
          return new GrantedResult(true)
        case 'checkBatteryOptimization':
        case 'requestIgnoreBatteryOptimization':
          return new IgnoredResult(true)
        case 'openAutoStartSettings':
          return new OpenedResult(false)
        case 'openNotificationSettings':
          try {
            await notificationManager.openNotificationSettings(this.context)
            return new OpenedResult(true)
          } catch (_) {
            return new OpenedResult(false)
          }
        case 'ensureChannel':
          return this.ensureChannel(payload)
        case 'ensureChannels':
          return this.ensureChannels(payload)
        case 'getChannelStatus':
          return this.getChannelStatus(payload)
        case 'post':
          return this.post(payload)
        case 'cancel':
          return this.cancel(payload)
        case 'cancelAll':
          await notificationManager.cancelAll()
          this.posted.clear()
          return new CancelledResult(true)
        default:
          throw new Error(`Unsupported notifications.core method: ${method}`)
      }
    } catch (error) {
      throw new Error(String(error))
    }
  }

  private async ensureChannel(payload: Record<string, Object>): Promise<Object> {
    try {
      const spec = parseChannelSpec(payload)
      if (!spec) throw new Error('Channel id and name are required')
      const slots = await notificationManager.getSlots()
      const existing = new Set(slots.map((slot) => slot.notificationType)
        .filter((type) => type !== undefined))
      const created = await this.ensureSpec(spec, existing)
      return new ChannelResult(spec.id, created)
    } catch (error) {
      throw new Error(String(error))
    }
  }

  private async ensureChannels(payload: Record<string, Object>): Promise<Object> {
    try {
      const value = payload['channels']
      if (!Array.isArray(value)) throw new Error('channels array is required')
      const slots = await notificationManager.getSlots()
      const existing = new Set(slots.map((slot) => slot.notificationType)
        .filter((type) => type !== undefined))
      const results: Array<Object> = []
      for (const raw of value as Array<Object>) {
        if (typeof raw !== 'object' || raw === null) continue
        const spec = parseChannelSpec(raw as Record<string, Object>)
        if (!spec) continue
        results.push(new ChannelResult(spec.id, await this.ensureSpec(spec, existing)))
      }
      return new ChannelsResult(results)
    } catch (error) {
      throw new Error(String(error))
    }
  }

  private async ensureSpec(spec: ChannelSpec, existing: Set<notificationManager.SlotType | undefined>): Promise<boolean> {
    try {
      const created = !existing.has(spec.slotType)
      if (created) {
        await notificationManager.addSlot(spec.slotType)
        existing.add(spec.slotType)
      }
      this.channels.set(spec.id, spec)
      return created
    } catch (error) {
      throw new Error(String(error))
    }
  }

  private async getChannelStatus(payload: Record<string, Object>): Promise<Object> {
    try {
      const id = optionalString(payload, 'id') ?? optionalString(payload, 'channelId')
      const slots = await notificationManager.getSlots()
      if (id) {
        const spec = this.channels.get(id)
        if (!spec) return missingChannelStatus(id)
        return this.channelStatus(spec, slots)
      }
      const statuses: Array<Object> = []
      for (const spec of this.channels.values()) statuses.push(this.channelStatus(spec, slots))
      return new ChannelsResult(statuses)
    } catch (error) {
      throw new Error(String(error))
    }
  }

  private channelStatus(spec: ChannelSpec, slots: Array<notificationManager.NotificationSlot>): ChannelStatus {
    const slot = slots.find((item) => item.notificationType === spec.slotType)
    if (!slot) return missingChannelStatus(spec.id)
    let level: number | undefined = undefined
    if (deviceInfo.sdkApiVersion >= 20) level = slot.notificationLevel
    return new ChannelStatus(spec.id, true, spec.name, level ?? spec.importance, spec.sound,
      slot.vibrationEnabled ?? spec.vibration, slot.badgeFlag ?? spec.showBadge,
      slot.lockscreenVisibility ?? null, slot.enabled === false || level === notificationManager.SlotLevel.LEVEL_NONE)
  }

  private async post(payload: Record<string, Object>): Promise<Object> {
    try {
      if (!await notificationManager.isNotificationEnabled()) throw new Error('Notification permission not granted')
      const channelId = optionalString(payload, 'channelId')
      const title = optionalString(payload, 'title')
      if (!channelId || !title) throw new Error('channelId and title are required')
      const body = optionalString(payload, 'body') ?? ''
      const bigText = optionalString(payload, 'bigText')
      const tag = optionalString(payload, 'tag')
      const id = notificationId(payload) ?? nextNotificationId++
      const silent = booleanValue(payload, 'silent', false)
      const spec = this.channels.get(channelId)
      const slotType = silent ? notificationManager.SlotType.CONTENT_INFORMATION : spec?.slotType ??
        slotTypeFor(priorityOf(payload['priority']), true)
      if (!spec) {
        this.channels.set(channelId,
          new ChannelSpec(channelId, channelId, '', priorityOf(payload['priority']), !silent, true, true))
      }

      const content: notificationManager.NotificationContent = bigText ? {
        notificationContentType: notificationManager.ContentType.NOTIFICATION_CONTENT_LONG_TEXT,
        longText: {
          title,
          text: body,
          longText: bigText,
          briefText: body.length > 0 ? body : title,
          expandedTitle: title,
        },
      } : {
        notificationContentType: notificationManager.ContentType.NOTIFICATION_CONTENT_BASIC_TEXT,
        normal: { title, text: body },
      }
      const deepLink = optionalString(payload, 'deepLink')
      const want: Want = {
        bundleName: this.context.abilityInfo.bundleName,
        abilityName: this.context.abilityInfo.name,
      }
      if (deepLink !== undefined) {
        want.uri = deepLink
      }
      const agent = await wantAgent.getWantAgent({
        wants: [want],
        actionType: wantAgent.OperationType.START_ABILITY,
        requestCode: id,
        actionFlags: [wantAgent.WantAgentFlags.UPDATE_PRESENT_FLAG],
      })
      const request: notificationManager.NotificationRequest = {
        content,
        id,
        notificationSlotType: slotType,
        tapDismissed: booleanValue(payload, 'autoCancel', true),
        isAlertOnce: booleanValue(payload, 'onlyAlertOnce', false),
        wantAgent: agent,
      }
      if (tag !== undefined) {
        request.label = tag
      }
      await notificationManager.publish(request)
      this.posted.set(notificationKey(id, tag), channelId)
      return new PostedResult(id, tag ?? null)
    } catch (error) {
      throw new Error(String(error))
    }
  }

  private async cancel(payload: Record<string, Object>): Promise<Object> {
    try {
      const id = notificationId(payload)
      const tag = optionalString(payload, 'tag')
      const channelId = optionalString(payload, 'channelId')
      if (id !== undefined) {
        if (tag !== undefined) {
          await notificationManager.cancel(id, tag)
        } else {
          await notificationManager.cancel(id)
        }
        this.posted.delete(notificationKey(id, tag))
        return new CancelledResult(1)
      }
      if (!channelId) throw new Error('Either id or channelId is required to cancel notifications')
      const spec = this.channels.get(channelId)
      if (!spec) return new CancelledResult(0)
      const active = await notificationManager.getActiveNotifications()
      let cancelled = 0
      for (const request of active) {
        if (request.id === undefined) continue
        const key = notificationKey(request.id, request.label)
        const posted = this.posted.get(key)
        if (posted !== undefined ? posted !== channelId : request.notificationSlotType !== spec.slotType) continue
        if (request.label !== undefined) {
          await notificationManager.cancel(request.id, request.label)
        } else {
          await notificationManager.cancel(request.id)
        }
        this.posted.delete(key)
        cancelled++
      }
      return new CancelledResult(cancelled)
    } catch (error) {
      throw new Error(String(error))
    }
  }
}
