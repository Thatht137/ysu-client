import { abilityAccessCtrl, common, Permissions } from '@kit.AbilityKit'
import { preferences } from '@kit.ArkData'
import { systemDateTime } from '@kit.BasicServicesKit'
import { calendarManager } from '@kit.CalendarKit'
import { CapabilityDescriptor, NativeCapability, optionalString } from './NativeCapability'

const ACCOUNT_NAME = 'Fighting Club'
const DEFAULT_DISPLAY_NAME = 'Fighting Club · 日程'
const DEFAULT_COLOR = 0xFF2563EB
const DEFAULT_NAMESPACE = 'default'
const SYNC_KEY_PREFIX = 'orahako:'
const PREFERENCES_NAME = 'orahako_calendar_sync'

const CALENDAR_PERMISSIONS: Array<Permissions> = [
  'ohos.permission.READ_CALENDAR',
  'ohos.permission.WRITE_CALENDAR',
]

class IncomingCalendarEvent {
  readonly uid: string
  readonly title: string
  readonly location: string
  readonly description: string
  readonly startAt: number
  readonly endAt: number
  readonly remindMinutes: number | undefined
  readonly syncKey: string

  constructor(
    uid: string,
    title: string,
    location: string,
    description: string,
    startAt: number,
    endAt: number,
    remindMinutes: number | undefined,
    namespace: string,
  ) {
    this.uid = uid
    this.title = title
    this.location = location
    this.description = description
    this.startAt = startAt
    this.endAt = endAt
    this.remindMinutes = remindMinutes
    this.syncKey = `${namespacePrefix(namespace)}${uid}`
  }

  fingerprint(): string {
    return `${this.title}|${this.location}|${this.description}|${this.startAt}|${this.endAt}|${this.remindMinutes ?? -1}`
  }
}

class StoredEventRecord {
  readonly id: number
  readonly fingerprint: string

  constructor(id: number, fingerprint: string) {
    this.id = id
    this.fingerprint = fingerprint
  }
}

class ExistingEvent {
  readonly id: number
  readonly fingerprint: string

  constructor(id: number, fingerprint: string) {
    this.id = id
    this.fingerprint = fingerprint
  }
}

class DiffStats {
  created: number = 0
  updated: number = 0
  deleted: number = 0
}

class PermissionResult {
  readonly granted: boolean

  constructor(granted: boolean) {
    this.granted = granted
  }
}

class SyncResult {
  readonly namespace: string
  readonly synced: number
  readonly created: number
  readonly updated: number
  readonly deleted: number
  readonly calendarId: number
  readonly dedicated: boolean

  constructor(namespace: string, synced: number, stats: DiffStats, calendarId: number) {
    this.namespace = namespace
    this.synced = synced
    this.created = stats.created
    this.updated = stats.updated
    this.deleted = stats.deleted
    this.calendarId = calendarId
    this.dedicated = true
  }
}

class RemoveResult {
  readonly namespace: string
  readonly deleted: number

  constructor(namespace: string, deleted: number) {
    this.namespace = namespace
    this.deleted = deleted
  }
}

class ClearResult {
  readonly cleared: boolean
  readonly namespace?: string

  constructor(cleared: boolean, namespace?: string) {
    this.cleared = cleared
    this.namespace = namespace
  }
}

function normalizeNamespace(raw: Object | undefined): string {
  if (typeof raw !== 'string') return DEFAULT_NAMESPACE
  const cleaned = raw.trim().replace(/[^A-Za-z0-9._-]/g, '_').replace(/^_+|_+$/g, '')
  return cleaned.length > 0 ? cleaned : DEFAULT_NAMESPACE
}

function namespacePrefix(namespace: string): string {
  return `${SYNC_KEY_PREFIX}${namespace}:`
}

function parseIncomingCalendarEvents(
  raw: Object | undefined,
  namespace: string,
): Array<IncomingCalendarEvent> | undefined {
  if (!Array.isArray(raw)) return undefined
  const parsed: Array<IncomingCalendarEvent> = []
  const seenUids = new Set<string>()
  for (const item of raw as Array<Object>) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) continue
    const map = item as Record<string, Object>
    const rawUid = map['uid']
    const rawTitle = map['title']
    const rawStartAt = map['startAt']
    const rawEndAt = map['endAt']
    if (typeof rawUid !== 'string' || typeof rawTitle !== 'string') continue
    if (typeof rawStartAt !== 'number' || typeof rawEndAt !== 'number') continue
    const uid = rawUid.trim()
    const title = rawTitle.trim()
    const startAt = Math.trunc(rawStartAt)
    const endAt = Math.trunc(rawEndAt)
    if (uid.length === 0 || title.length === 0 || endAt <= startAt || seenUids.has(uid)) continue
    seenUids.add(uid)

    const rawLocation = map['location']
    const rawDescription = map['description']
    const rawRemindMinutes = map['remindMinutes']
    const location = typeof rawLocation === 'string' ? rawLocation.trim() : ''
    const description = typeof rawDescription === 'string' ? rawDescription.trim() : ''
    const parsedReminder = typeof rawRemindMinutes === 'number' ? Math.trunc(rawRemindMinutes) : 0
    const remindMinutes = parsedReminder > 0 ? parsedReminder : undefined
    parsed.push(new IncomingCalendarEvent(
      uid,
      title,
      location,
      description,
      startAt,
      endAt,
      remindMinutes,
      namespace,
    ))
  }
  return parsed
}

function toSystemEvent(
  event: IncomingCalendarEvent,
  timeZone: string,
  id?: number,
): calendarManager.Event {
  const location: calendarManager.Location = { location: event.location }
  const systemEvent: calendarManager.Event = {
    type: calendarManager.EventType.NORMAL,
    title: event.title,
    location,
    description: event.description,
    startTime: event.startAt,
    endTime: event.endAt,
    isAllDay: false,
    timeZone,
    identifier: event.syncKey,
  }
  if (id !== undefined) {
    systemEvent.id = id
  }
  if (event.remindMinutes !== undefined) {
    systemEvent.reminderTime = [event.remindMinutes]
  }
  return systemEvent
}

function fingerprintOfSystemEvent(event: calendarManager.Event): string {
  const firstReminder = event.reminderTime !== undefined && event.reminderTime.length > 0
    ? event.reminderTime[0]
    : undefined
  const reminder = firstReminder !== undefined && firstReminder > 0 ? Math.trunc(firstReminder) : -1
  return `${event.title ?? ''}|${event.location?.location ?? ''}|${event.description ?? ''}|${event.startTime}|${event.endTime}|${reminder}`
}

function decodeStoredRecord(value: preferences.ValueType): StoredEventRecord | undefined {
  if (typeof value !== 'string') return undefined
  try {
    const parsed = JSON.parse(value) as Record<string, Object>
    const id = parsed['id']
    const fingerprint = parsed['fingerprint']
    if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0 || typeof fingerprint !== 'string') {
      return undefined
    }
    return new StoredEventRecord(id, fingerprint)
  } catch (_) {
    return undefined
  }
}

function encodeStoredRecord(record: StoredEventRecord): string {
  return JSON.stringify(record)
}

export class CalendarSyncCapability implements NativeCapability {
  readonly descriptor: CapabilityDescriptor = {
    id: 'calendar.sync',
    version: 1,
    methods: ['checkPermissions', 'requestPermissions', 'sync', 'upsert', 'remove', 'clear'],
  }

  private readonly context: common.UIAbilityContext
  private readonly manager: calendarManager.CalendarManager
  private readonly atManager: abilityAccessCtrl.AtManager
  private store: preferences.Preferences | undefined

  constructor(context: common.UIAbilityContext) {
    this.context = context
    this.manager = calendarManager.getCalendarManager(context)
    this.atManager = abilityAccessCtrl.createAtManager()
  }

  async invoke(method: string, payload: Record<string, Object>): Promise<Object> {
    if (method === 'checkPermissions') return new PermissionResult(this.hasCalendarPermissions())
    if (method === 'requestPermissions') return await this.requestPermissions()
    if (method === 'sync') return await this.sync(payload, true)
    if (method === 'upsert') return await this.sync(payload, false)
    if (method === 'remove') return await this.remove(payload)
    if (method === 'clear') return await this.clear(payload)
    throw new Error(`Unsupported calendar.sync method: ${method}`)
  }

  private hasCalendarPermissions(): boolean {
    try {
      const tokenId = this.context.applicationInfo.accessTokenId
      return CALENDAR_PERMISSIONS.every((permission) =>
        this.atManager.checkAccessTokenSync(tokenId, permission) === abilityAccessCtrl.GrantStatus.PERMISSION_GRANTED)
    } catch {
      return false
    }
  }

  private async requestPermissions(): Promise<PermissionResult> {
    if (this.hasCalendarPermissions()) return new PermissionResult(true)
    try {
      await this.atManager.requestPermissionsFromUser(this.context, CALENDAR_PERMISSIONS)
    } catch (_) {
      // The current grant state is the authoritative result if the request UI fails.
    }
    return new PermissionResult(this.hasCalendarPermissions())
  }

  private async getStore(): Promise<preferences.Preferences> {
    try {
      if (this.store === undefined) {
        this.store = await preferences.getPreferences(this.context, PREFERENCES_NAME)
      }
      return this.store
    } catch (error) {
      throw new Error(String(error))
    }
  }

  private account(displayName: string): calendarManager.CalendarAccount {
    return {
      name: ACCOUNT_NAME,
      type: calendarManager.CalendarType.LOCAL,
      displayName,
    }
  }

  private async ensureTargetCalendar(displayName: string): Promise<calendarManager.Calendar> {
    const account = this.account(displayName)
    let calendar: calendarManager.Calendar
    let created = false
    try {
      calendar = await this.manager.getCalendar(account)
    } catch (_) {
      try {
        calendar = await this.manager.createCalendar(account)
        created = true
      } catch (error) {
        throw new Error(String(error))
      }
    }
    try {
      const config = calendar.getConfig()
      if (created || config.enableReminder !== true) {
        await calendar.setConfig({
          enableReminder: true,
          color: config.color ?? DEFAULT_COLOR,
        })
      }
      return calendar
    } catch (error) {
      throw new Error(String(error))
    }
  }

  private async findDedicatedCalendar(): Promise<calendarManager.Calendar | undefined> {
    try {
      const calendars = await this.manager.getAllCalendars()
      for (const calendar of calendars) {
        const account = calendar.getAccount()
        if (account.name === ACCOUNT_NAME && account.type === calendarManager.CalendarType.LOCAL) return calendar
      }
      return undefined
    } catch (error) {
      throw new Error(String(error))
    }
  }

  private async reconcileRecords(
    calendar: calendarManager.Calendar,
    store: preferences.Preferences,
    namespace: string,
  ): Promise<Map<string, ExistingEvent>> {
    try {
      const prefix = namespacePrefix(namespace)
      const values = store.getAllSync() as Record<string, preferences.ValueType>
      const persisted = new Map<string, StoredEventRecord>()
      for (const key of Object.keys(values)) {
        if (!key.startsWith(prefix)) continue
        const record = decodeStoredRecord(values[key])
        if (record !== undefined) persisted.set(key, record)
      }

      const events = await calendar.getEvents()
      const ownedEvents = new Map<string, calendarManager.Event>()
      for (const event of events) {
        const identifier = event.identifier
        if (event.id !== undefined && event.id > 0 && identifier !== undefined && identifier.startsWith(prefix)) {
          ownedEvents.set(identifier, event)
        }
      }

      const existing = new Map<string, ExistingEvent>()
      let dirty = false
      for (const key of Object.keys(values)) {
        if (!key.startsWith(prefix)) continue
        const event = ownedEvents.get(key)
        if (event === undefined || event.id === undefined) {
          await store.delete(key)
          dirty = true
          continue
        }
        const fingerprint = fingerprintOfSystemEvent(event)
        existing.set(key, new ExistingEvent(event.id, fingerprint))
        const record = persisted.get(key)
        if (record === undefined || record.id !== event.id || record.fingerprint !== fingerprint) {
          await store.put(key, encodeStoredRecord(new StoredEventRecord(event.id, fingerprint)))
          dirty = true
        }
      }

      for (const entry of ownedEvents) {
        const key = entry[0]
        const event = entry[1]
        if (existing.has(key) || event.id === undefined) continue
        const fingerprint = fingerprintOfSystemEvent(event)
        existing.set(key, new ExistingEvent(event.id, fingerprint))
        await store.put(key, encodeStoredRecord(new StoredEventRecord(event.id, fingerprint)))
        dirty = true
      }
      if (dirty) await store.flush()
      return existing
    } catch (error) {
      throw new Error(String(error))
    }
  }

  private async sync(payload: Record<string, Object>, deleteMissing: boolean): Promise<SyncResult> {
    try {
      if (!this.hasCalendarPermissions()) throw new Error('Calendar permission not granted')
      const namespace = normalizeNamespace(payload['namespace'])
      const events = parseIncomingCalendarEvents(payload['events'], namespace)
      if (events === undefined) throw new Error('Missing events')
      const timeZone = optionalString(payload, 'timeZone') ?? await systemDateTime.getTimezone()
      const displayName = optionalString(payload, 'calendarName') ?? DEFAULT_DISPLAY_NAME
      const calendar = await this.ensureTargetCalendar(displayName)
      const store = await this.getStore()
      const existingByKey = await this.reconcileRecords(calendar, store, namespace)
      const incomingKeys = new Set<string>()
      const stats = new DiffStats()
      let dirty = false

      // Write new and changed events before deleting anything missing from a full sync.
      for (const event of events) {
        incomingKeys.add(event.syncKey)
        const existing = existingByKey.get(event.syncKey)
        const fingerprint = event.fingerprint()
        if (existing !== undefined && existing.fingerprint === fingerprint) continue
        if (existing === undefined) {
          const id = await calendar.addEvent(toSystemEvent(event, timeZone))
          await store.put(event.syncKey, encodeStoredRecord(new StoredEventRecord(id, fingerprint)))
          existingByKey.set(event.syncKey, new ExistingEvent(id, fingerprint))
          stats.created += 1
        } else {
          await calendar.updateEvent(toSystemEvent(event, timeZone, existing.id))
          await store.put(event.syncKey, encodeStoredRecord(new StoredEventRecord(existing.id, fingerprint)))
          existingByKey.set(event.syncKey, new ExistingEvent(existing.id, fingerprint))
          stats.updated += 1
        }
        dirty = true
      }

      if (deleteMissing) {
        for (const entry of existingByKey) {
          const key = entry[0]
          const existing = entry[1]
          if (incomingKeys.has(key)) continue
          await calendar.deleteEvent(existing.id)
          await store.delete(key)
          stats.deleted += 1
          dirty = true
        }
      }
      if (dirty) await store.flush()
      return new SyncResult(namespace, events.length, stats, calendar.id)
    } catch (error) {
      throw new Error(String(error))
    }
  }

  private async remove(payload: Record<string, Object>): Promise<RemoveResult> {
    try {
      if (!this.hasCalendarPermissions()) throw new Error('Calendar permission not granted')
      const rawUids = payload['uids']
      if (!Array.isArray(rawUids)) throw new Error('Missing uids')
      const namespace = normalizeNamespace(payload['namespace'])
      const prefix = namespacePrefix(namespace)
      const syncKeys = new Set<string>()
      for (const rawUid of rawUids as Array<Object>) {
        if (typeof rawUid !== 'string') continue
        const uid = rawUid.trim()
        if (uid.length > 0) syncKeys.add(`${prefix}${uid}`)
      }
      if (syncKeys.size === 0) return new RemoveResult(namespace, 0)

      const store = await this.getStore()
      const calendar = await this.findDedicatedCalendar()
      if (calendar === undefined) {
        for (const key of syncKeys) await store.delete(key)
        await store.flush()
        return new RemoveResult(namespace, 0)
      }

      const existingByKey = await this.reconcileRecords(calendar, store, namespace)
      let deleted = 0
      for (const key of syncKeys) {
        const existing = existingByKey.get(key)
        if (existing === undefined) continue
        await calendar.deleteEvent(existing.id)
        await store.delete(key)
        deleted += 1
      }
      if (deleted > 0) await store.flush()
      return new RemoveResult(namespace, deleted)
    } catch (error) {
      throw new Error(String(error))
    }
  }

  private async deleteStoredPrefix(store: preferences.Preferences, prefix: string): Promise<boolean> {
    try {
      const values = store.getAllSync() as Record<string, preferences.ValueType>
      let dirty = false
      for (const key of Object.keys(values)) {
        if (!key.startsWith(prefix)) continue
        await store.delete(key)
        dirty = true
      }
      return dirty
    } catch (error) {
      throw new Error(String(error))
    }
  }

  private async clear(payload: Record<string, Object>): Promise<ClearResult> {
    try {
      if (!this.hasCalendarPermissions()) return new ClearResult(false)
      const rawNamespace = optionalString(payload, 'namespace')
      const store = await this.getStore()
      const calendar = await this.findDedicatedCalendar()

      if (rawNamespace !== undefined) {
        const namespace = normalizeNamespace(rawNamespace)
        const prefix = namespacePrefix(namespace)
        let dirty = false
        if (calendar !== undefined) {
          const events = await calendar.getEvents()
          for (const event of events) {
            if (event.id !== undefined && event.identifier !== undefined && event.identifier.startsWith(prefix)) {
              await calendar.deleteEvent(event.id)
            }
          }
          dirty = await this.deleteStoredPrefix(store, prefix)
          const remaining = await calendar.getEvents()
          if (remaining.length === 0) {
            await this.manager.deleteCalendar(calendar)
            dirty = await this.deleteStoredPrefix(store, SYNC_KEY_PREFIX) || dirty
          }
        } else {
          dirty = await this.deleteStoredPrefix(store, prefix)
        }
        if (dirty) await store.flush()
        return new ClearResult(true, namespace)
      }

      if (calendar !== undefined) await this.manager.deleteCalendar(calendar)
      const dirty = await this.deleteStoredPrefix(store, SYNC_KEY_PREFIX)
      if (dirty) await store.flush()
      return new ClearResult(true)
    } catch (error) {
      throw new Error(String(error))
    }
  }
}
