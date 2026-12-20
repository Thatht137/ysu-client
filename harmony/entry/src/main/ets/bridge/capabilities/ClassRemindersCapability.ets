import { common } from '@kit.AbilityKit'
import { preferences } from '@kit.ArkData'
import { BusinessError, deviceInfo } from '@kit.BasicServicesKit'
import { reminderAgentManager } from '@kit.BackgroundTasksKit'
import { notificationManager } from '@kit.NotificationKit'
import { CapabilityDescriptor, NativeCapability, optionalString } from './NativeCapability'

const PREFERENCES_NAME = 'orahako_class_reminders'
const ALARMS_KEY = 'alarms'
const REMINDER_IDS_KEY = 'reminderIds'
const MAX_REMINDERS = 20
const MISSING_REMINDER_ERROR = 1700003

class ScheduleResult {
  readonly scheduled: number
  readonly namespace?: string

  constructor(scheduled: number, namespace?: string) {
    this.scheduled = scheduled
    this.namespace = namespace
  }
}

class CancelResult {
  readonly cancelled: boolean = true
  readonly namespace?: string

  constructor(namespace?: string) {
    this.namespace = namespace
  }
}

class LiveUpdateSupportResult {
  readonly supported: boolean = false
  readonly sdkInt: number

  constructor(sdkInt: number) {
    this.sdkInt = sdkInt
  }
}

class DebugResult {
  readonly posted: boolean

  constructor(posted: boolean) {
    this.posted = posted
  }
}

class DebugAlarm {
  readonly alarmId: string
  readonly alarmTime: number
  readonly startAt: number
  readonly remindMinutes: number = 15
  readonly courseName: string
  readonly classroom: string
  readonly startTime: string
  readonly endAt: number
  readonly liveUpdateEnabled: boolean
  readonly vibrationEnabled: boolean

  constructor(
    startAt: number,
    startTime: string,
    courseName: string,
    classroom: string,
    liveUpdateEnabled: boolean,
    vibrationEnabled: boolean,
  ) {
    this.alarmId = `debug-${startAt}`
    this.alarmTime = startAt - 15 * 60_000
    this.startAt = startAt
    this.courseName = courseName
    this.classroom = classroom
    this.startTime = startTime
    this.endAt = startAt + 45 * 60_000
    this.liveUpdateEnabled = liveUpdateEnabled
    this.vibrationEnabled = vibrationEnabled
  }
}

class PersistedReminders {
  readonly alarms: Array<Record<string, Object>>
  readonly reminderIds: Record<string, number>

  constructor(alarms: Array<Record<string, Object>>, reminderIds: Record<string, number>) {
    this.alarms = alarms
    this.reminderIds = reminderIds
  }
}

function emptyPersistedReminders(): PersistedReminders {
  const reminderIds: Record<string, number> = {}
  return new PersistedReminders([], reminderIds)
}

export class ClassRemindersCapability implements NativeCapability {
  readonly descriptor: CapabilityDescriptor = {
    id: 'reminders.classes',
    version: 1,
    methods: ['schedule', 'cancel', 'checkLiveUpdateSupport', 'debug'],
  }

  private readonly context: common.Context
  private store: preferences.Preferences | null = null
  private tail: Promise<void> = Promise.resolve()

  constructor(context: common.Context) {
    this.context = context
  }

  invoke(method: string, payload: Record<string, Object>): Promise<Object> {
    if (method === 'checkLiveUpdateSupport') {
      return Promise.resolve(new LiveUpdateSupportResult(deviceInfo.sdkApiVersion))
    }
    if (method === 'schedule') return this.enqueue(() => this.schedule(payload))
    if (method === 'cancel') return this.enqueue(() => this.cancel(payload))
    if (method === 'debug') return this.enqueue(() => this.debug(payload))
    throw new Error(`Unsupported reminders.classes method: ${method}`)
  }

  private enqueue(operation: () => Promise<Object>): Promise<Object> {
    const result = this.tail.then(operation)
    this.tail = result.then((): void => {}, (): void => {})
    return result
  }

  private async getStore(): Promise<preferences.Preferences> {
    try {
      if (!this.store) {
        this.store = await preferences.getPreferences(this.context, PREFERENCES_NAME)
      }
      return this.store
    } catch (error) {
      throw new Error(String(error))
    }
  }

  private async schedule(payload: Record<string, Object>): Promise<Object> {
    const incoming = this.alarmsOf(payload)
    if (incoming === null) throw new Error('Missing alarms')
    const namespace = optionalString(payload, 'namespace')
    const store = await this.getStore()
    const current = this.readState(store)
    let merged = incoming
    if (namespace !== undefined) {
      merged = current.alarms.filter((alarm) => alarm['namespace'] !== namespace)
      for (const alarm of incoming) {
        const copy = JSON.parse(JSON.stringify(alarm)) as Record<string, Object>
        copy['namespace'] = namespace
        merged.push(copy)
      }
    }
    await this.replaceReminders(store, current, merged)
    return new ScheduleResult(incoming.length, namespace)
  }

  private async cancel(payload: Record<string, Object>): Promise<Object> {
    const namespace = optionalString(payload, 'namespace')
    const store = await this.getStore()
    const current = this.readState(store)
    if (namespace === undefined) {
      await this.cancelReminderIds(current.reminderIds)
      await this.saveState(store, emptyPersistedReminders())
      return new CancelResult()
    }

    const kept: Array<Record<string, Object>> = []
    const keptIds: Record<string, number> = {}
    const cancelledIds: Record<string, number> = {}
    for (const alarm of current.alarms) {
      const alarmId = this.alarmId(alarm)
      const reminderId = current.reminderIds[alarmId]
      if (alarm['namespace'] === namespace) {
        if (reminderId !== undefined) cancelledIds[alarmId] = reminderId
      } else {
        kept.push(alarm)
        if (reminderId !== undefined) keptIds[alarmId] = reminderId
      }
    }
    await this.cancelReminderIds(cancelledIds)
    await this.saveState(store, new PersistedReminders(kept, keptIds))
    return new CancelResult(namespace)
  }

  private async debug(payload: Record<string, Object>): Promise<Object> {
    const courseName = optionalString(payload, 'courseName') ?? '测试课程'
    const classroom = optionalString(payload, 'classroom') ?? '调试教室'
    const rawMinutes = payload['startInMinutes']
    const startInMinutes = typeof rawMinutes === 'number' && Number.isFinite(rawMinutes)
      ? Math.max(0, Math.floor(rawMinutes))
      : 2
    const now = Date.now()
    const startAt = now + Math.max(1000, startInMinutes * 60_000)
    const date = new Date(startAt)
    const startTime = `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`
    const debugAlarm = new DebugAlarm(
      startAt,
      startTime,
      courseName,
      classroom,
      payload['liveUpdateEnabled'] !== false,
      payload['vibrationEnabled'] === true,
    )
    const alarm = JSON.parse(JSON.stringify(debugAlarm)) as Record<string, Object>
    const store = await this.getStore()
    const current = this.readState(store)
    const merged = current.alarms.slice()
    merged.push(alarm)
    await this.replaceReminders(store, current, merged)
    return new DebugResult(true)
  }

  private alarmsOf(payload: Record<string, Object>): Array<Record<string, Object>> | null {
    const raw = payload['alarms']
    if (Array.isArray(raw)) return this.validAlarmObjects(raw as Array<Object>)
    if (typeof raw === 'string') return this.parseAlarmArray(raw)
    const alarmsJson = payload['alarmsJson']
    return typeof alarmsJson === 'string' ? this.parseAlarmArray(alarmsJson) : null
  }

  private parseAlarmArray(json: string): Array<Record<string, Object>> | null {
    try {
      const parsed = JSON.parse(json) as Object
      return Array.isArray(parsed) ? this.validAlarmObjects(parsed as Array<Object>) : null
    } catch (_) {
      return null
    }
  }

  private validAlarmObjects(values: Array<Object>): Array<Record<string, Object>> {
    const alarms: Array<Record<string, Object>> = []
    for (const value of values) {
      if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
        alarms.push(value as Record<string, Object>)
      }
    }
    return alarms
  }

  private readState(store: preferences.Preferences): PersistedReminders {
    try {
      const rawAlarms = store.getSync(ALARMS_KEY, '[]')
      let alarms: Array<Record<string, Object>> = []
      if (typeof rawAlarms === 'string') alarms = this.parseAlarmArray(rawAlarms) ?? []

      const reminderIds: Record<string, number> = {}
      const rawIds = store.getSync(REMINDER_IDS_KEY, '{}')
      if (typeof rawIds === 'string') {
        try {
          const parsed = JSON.parse(rawIds) as Record<string, Object>
          for (const alarmId of Object.keys(parsed)) {
            const value = parsed[alarmId]
            if (typeof value === 'number' && Number.isInteger(value) && value >= 0) {
              reminderIds[alarmId] = value
            }
          }
        } catch (_) {
          // A corrupt ID cache must not make the persisted alarm configuration unusable.
        }
      }
      return new PersistedReminders(alarms, reminderIds)
    } catch {
      return emptyPersistedReminders()
    }
  }

  private async saveState(store: preferences.Preferences, state: PersistedReminders): Promise<void> {
    try {
      store.putSync(ALARMS_KEY, JSON.stringify(state.alarms))
      store.putSync(REMINDER_IDS_KEY, JSON.stringify(state.reminderIds))
      await store.flush()
    } catch (error) {
      throw new Error(String(error))
    }
  }

  private async replaceReminders(
    store: preferences.Preferences,
    current: PersistedReminders,
    alarms: Array<Record<string, Object>>,
  ): Promise<void> {
    const upcoming = this.upcomingAlarms(alarms, Date.now())
    await this.cancelReminderIds(current.reminderIds)
    await this.saveState(store, emptyPersistedReminders())

    const published: Array<Record<string, Object>> = []
    const publishedIds: Record<string, number> = {}
    try {
      for (const alarm of upcoming) {
        const reminderId = await reminderAgentManager.publishReminder(this.reminderRequest(alarm, Date.now()))
        published.push(alarm)
        publishedIds[this.alarmId(alarm)] = reminderId
      }
      await this.saveState(store, new PersistedReminders(published, publishedIds))
    } catch (error) {
      try {
        await this.cancelReminderIds(publishedIds)
        await this.saveState(store, emptyPersistedReminders())
      } catch (cleanupError) {
        console.error(`Unable to clean up partially published class reminders: ${String(cleanupError)}`)
      }
      throw new Error(String(error))
    }
  }

  private upcomingAlarms(alarms: Array<Record<string, Object>>, now: number): Array<Record<string, Object>> {
    const seen = new Set<string>()
    const upcoming: Array<Record<string, Object>> = []
    const sorted = alarms.slice().sort((left, right) => {
      const timeDifference = this.numberValue(left, 'alarmTime', 0) - this.numberValue(right, 'alarmTime', 0)
      return timeDifference || this.alarmId(left).localeCompare(this.alarmId(right))
    })
    for (const alarm of sorted) {
      const alarmId = this.alarmId(alarm)
      const alarmTime = this.numberValue(alarm, 'alarmTime', 0)
      if (alarmId.length === 0 || alarmTime <= 0 || seen.has(alarmId)) continue
      seen.add(alarmId)
      if (this.startAt(alarm) > now) upcoming.push(alarm)
      if (upcoming.length === MAX_REMINDERS) break
    }
    return upcoming
  }

  private async cancelReminderIds(reminderIds: Record<string, number>): Promise<void> {
    for (const alarmId of Object.keys(reminderIds)) {
      try {
        await reminderAgentManager.cancelReminder(reminderIds[alarmId])
      } catch (error) {
        const businessError = error as BusinessError
        if (businessError.code !== MISSING_REMINDER_ERROR) throw new Error(String(error))
      }
    }
  }

  private reminderRequest(alarm: Record<string, Object>, now: number): reminderAgentManager.ReminderRequestTimer {
    const alarmTime = this.numberValue(alarm, 'alarmTime', now)
    const triggerTimeInSeconds = Math.max(1, Math.ceil((alarmTime - now) / 1000))
    const title = this.text(alarm, 'title') || this.text(alarm, 'courseName') || '课程提醒'
    const startTime = this.text(alarm, 'startTime')
    const classroom = this.text(alarm, 'subtitle') || this.text(alarm, 'location') || this.text(alarm, 'classroom')
    const explicitBody = this.text(alarm, 'body')
    const details = [startTime, classroom].filter((part) => part.length > 0).join(' · ')
    const content = explicitBody || details || `提前 ${this.remindMinutes(alarm)} 分钟提醒`
    const request: reminderAgentManager.ReminderRequestTimer = {
      reminderType: reminderAgentManager.ReminderType.REMINDER_TYPE_TIMER,
      triggerTimeInSeconds,
      title,
      content,
      notificationId: this.notificationId(this.alarmId(alarm)),
      wantAgent: {
        pkgName: this.context.applicationInfo.name,
        abilityName: 'EntryAbility',
        uri: this.deepLink(alarm),
        parameters: { alarmId: this.alarmId(alarm) },
      },
      slotType: notificationManager.SlotType.SOCIAL_COMMUNICATION,
      ringDuration: alarm['vibrationEnabled'] === true ? 1 : 0,
      tapDismissed: true,
    }
    const endAt = this.numberValue(alarm, 'endAt', 0)
    if (endAt > this.startAt(alarm)) request.autoDeletedTime = endAt
    return request
  }

  private deepLink(alarm: Record<string, Object>): string {
    const explicit = this.text(alarm, 'deepLink')
    if (explicit.length > 0) return explicit
    const route = this.text(alarm, 'deepLinkRoute') || 'schedule'
    if (route.startsWith('ysuclient://')) return route
    return `ysuclient://${route.replace(/^\/+/, '')}`
  }

  private alarmId(alarm: Record<string, Object>): string {
    return this.text(alarm, 'alarmId')
  }

  private startAt(alarm: Record<string, Object>): number {
    const explicit = this.numberValue(alarm, 'startAt', 0)
    if (explicit > 0) return explicit
    return this.numberValue(alarm, 'alarmTime', 0) + this.remindMinutes(alarm) * 60_000
  }

  private remindMinutes(alarm: Record<string, Object>): number {
    return Math.max(0, this.numberValue(alarm, 'remindMinutes', 15))
  }

  private numberValue(alarm: Record<string, Object>, key: string, fallback: number): number {
    const value = alarm[key]
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback
  }

  private text(alarm: Record<string, Object>, key: string): string {
    const value = alarm[key]
    return typeof value === 'string' ? value.trim() : ''
  }

  private notificationId(alarmId: string): number {
    let hash = 0
    for (let index = 0; index < alarmId.length; index++) {
      hash = (Math.imul(hash, 31) + alarmId.charCodeAt(index)) | 0
    }
    return hash === -2147483648 ? 1 : Math.abs(hash)
  }
}
