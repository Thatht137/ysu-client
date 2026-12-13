import { common } from '@kit.AbilityKit'
import { preferences } from '@kit.ArkData'
import { deviceInfo } from '@kit.BasicServicesKit'

const STORE_NAME = 'orahako_widgets_store'
const SNAPSHOT_PREFIX = 'snapshot_'
const GROUP_PREFIX = 'snapshot_group_'
const SETTINGS_PREFIX = 'settings_'
const ACTIVE_FORMS_KEY = 'active_forms'

export interface WidgetDeclaration {
  id: string
  formName: string
  provider: string
  capability: string
  defaultDimension: number
}

export interface ActiveFormRecord {
  formId: string
  formName: string
  dimension: number
}

interface StoredSnapshot {
  snapshot: Record<string, Object>
  updatedAt: number
}

export class StoredWidgetState {
  readonly snapshot: Record<string, Object> | null
  readonly settings: Record<string, Object> | null
  readonly updatedAt: number

  constructor(snapshot: Record<string, Object> | null, settings: Record<string, Object> | null, updatedAt: number) {
    this.snapshot = snapshot
    this.settings = settings
    this.updatedAt = updatedAt
  }

  get hasSnapshot(): boolean {
    return this.snapshot !== null && this.updatedAt > 0
  }
}

const DECLARATIONS: Array<WidgetDeclaration> = [
  { id: 'schedule', formName: 'schedule', provider: 'ScheduleCard', capability: 'widgets.schedule', defaultDimension: 3 },
  { id: 'tomorrow', formName: 'tomorrow', provider: 'TomorrowCard', capability: 'widgets.schedule', defaultDimension: 3 },
  { id: 'exam', formName: 'exam', provider: 'ExamCard', capability: 'widgets.exam', defaultDimension: 3 },
  { id: 'exam-compact', formName: 'exam_compact', provider: 'ExamCompactCard', capability: 'widgets.exam', defaultDimension: 2 },
]

export function getWidgetDeclarations(): Array<WidgetDeclaration> {
  return DECLARATIONS
}

export function findDeclarationById(widgetId: string): WidgetDeclaration | null {
  return DECLARATIONS.find((item: WidgetDeclaration) => item.id === widgetId) ?? null
}

export function findDeclarationByFormName(formName: string): WidgetDeclaration | null {
  return DECLARATIONS.find((item: WidgetDeclaration) => item.formName === formName) ?? null
}

function openStore(context: common.Context): preferences.Preferences {
  try {
    preferences.removePreferencesFromCacheSync(context, { name: STORE_NAME })
    return preferences.getPreferencesSync(context, { name: STORE_NAME })
  } catch (error) {
    throw new Error(String(error))
  }
}

function stringValue(store: preferences.Preferences, key: string): string {
  try {
    const value = store.getSync(key, '')
    return typeof value === 'string' ? value : ''
  } catch {
    return ''
  }
}

function flushStore(store: preferences.Preferences): void {
  try {
    if (deviceInfo.sdkApiVersion >= 14) {
      store.flushSync()
    } else {
      store.flush().catch((error: Error) => {
        console.error(`Unable to flush widget preferences: ${error.message}`)
      })
    }
  } catch (error) {
    throw new Error(String(error))
  }
}

function parseObject(value: string): Record<string, Object> | null {
  if (value.length === 0) return null
  try {
    const parsed = JSON.parse(value) as Record<string, Object>
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? parsed : null
  } catch (_) {
    return null
  }
}

function readSnapshot(store: preferences.Preferences, storageKey: string): StoredSnapshot | null {
  const parsed = parseObject(stringValue(store, `${SNAPSHOT_PREFIX}${storageKey}`))
  if (parsed === null) return null
  const snapshot = parsed['snapshot']
  const updatedAt = parsed['updatedAt']
  if (typeof snapshot !== 'object' || snapshot === null || Array.isArray(snapshot) || typeof updatedAt !== 'number') {
    return null
  }
  return { snapshot: snapshot as Record<string, Object>, updatedAt }
}

export function saveWidgetSnapshot(
  context: common.Context,
  widgetIds: Array<string>,
  snapshot: Record<string, Object>,
  settings?: Record<string, Object>,
  snapshotGroup?: string,
): void {
  try {
    const store = openStore(context)
    const envelope: StoredSnapshot = { snapshot, updatedAt: Date.now() }
    for (const widgetId of widgetIds) {
      const declaration = findDeclarationById(widgetId)
      if (declaration === null) throw new Error(`Unknown native widget: ${widgetId}`)
      const storageKey = snapshotGroup !== undefined && snapshotGroup.length > 0 ? snapshotGroup : widgetId
      store.putSync(`${SNAPSHOT_PREFIX}${storageKey}`, JSON.stringify(envelope))
      if (snapshotGroup !== undefined && snapshotGroup.length > 0) {
        store.putSync(`${GROUP_PREFIX}${widgetId}`, snapshotGroup)
      } else {
        store.deleteSync(`${GROUP_PREFIX}${widgetId}`)
      }
      if (settings !== undefined) store.putSync(`${SETTINGS_PREFIX}${widgetId}`, JSON.stringify(settings))
    }
    flushStore(store)
  } catch (error) {
    throw new Error(String(error))
  }
}

export function saveWidgetSettings(
  context: common.Context,
  widgetIds: Array<string>,
  settings: Record<string, Object>,
): void {
  try {
    const store = openStore(context)
    for (const widgetId of widgetIds) {
      if (findDeclarationById(widgetId) === null) throw new Error(`Unknown native widget: ${widgetId}`)
      store.putSync(`${SETTINGS_PREFIX}${widgetId}`, JSON.stringify(settings))
    }
    flushStore(store)
  } catch (error) {
    throw new Error(String(error))
  }
}

export function clearWidgetData(context: common.Context, widgetIds?: Array<string>): void {
  try {
    const store = openStore(context)
    if (widgetIds === undefined) {
      store.clearSync()
    } else {
      const sharedGroups = new Set<string>()
      for (const widgetId of widgetIds) {
        const group = stringValue(store, `${GROUP_PREFIX}${widgetId}`)
        if (group.length > 0) sharedGroups.add(group)
        store.deleteSync(`${SNAPSHOT_PREFIX}${widgetId}`)
        store.deleteSync(`${GROUP_PREFIX}${widgetId}`)
        store.deleteSync(`${SETTINGS_PREFIX}${widgetId}`)
      }
      for (const group of sharedGroups) {
        const stillUsed = DECLARATIONS.some((declaration: WidgetDeclaration) =>
          !widgetIds.includes(declaration.id) && stringValue(store, `${GROUP_PREFIX}${declaration.id}`) === group)
        if (!stillUsed) store.deleteSync(`${SNAPSHOT_PREFIX}${group}`)
      }
    }
    flushStore(store)
  } catch (error) {
    throw new Error(String(error))
  }
}

export function readWidgetState(context: common.Context, widgetId: string): StoredWidgetState {
  const store = openStore(context)
  const group = stringValue(store, `${GROUP_PREFIX}${widgetId}`)
  const stored = readSnapshot(store, group.length > 0 ? group : widgetId)
  return new StoredWidgetState(
    stored?.snapshot ?? null,
    parseObject(stringValue(store, `${SETTINGS_PREFIX}${widgetId}`)),
    stored?.updatedAt ?? 0,
  )
}

function parseActiveForms(value: string): Array<ActiveFormRecord> {
  if (value.length === 0) return []
  try {
    const parsed = JSON.parse(value) as Array<Object>
    if (!Array.isArray(parsed)) return []
    const forms: Array<ActiveFormRecord> = []
    for (const item of parsed) {
      const record = item as Record<string, Object>
      const formId = record['formId']
      const formName = record['formName']
      const dimension = record['dimension']
      if (typeof formId === 'string' && typeof formName === 'string' && typeof dimension === 'number') {
        forms.push({ formId, formName, dimension })
      }
    }
    return forms
  } catch (_) {
    return []
  }
}

export function registerActiveForm(
  context: common.Context,
  formId: string,
  formName: string,
  dimension: number,
): void {
  try {
    const store = openStore(context)
    const forms = parseActiveForms(stringValue(store, ACTIVE_FORMS_KEY)).filter(
      (form: ActiveFormRecord) => form.formId !== formId)
    forms.push({ formId, formName, dimension })
    store.putSync(ACTIVE_FORMS_KEY, JSON.stringify(forms))
    flushStore(store)
  } catch (error) {
    throw new Error(String(error))
  }
}

export function unregisterActiveForm(context: common.Context, formId: string): void {
  try {
    const store = openStore(context)
    const forms = parseActiveForms(stringValue(store, ACTIVE_FORMS_KEY)).filter(
      (form: ActiveFormRecord) => form.formId !== formId)
    store.putSync(ACTIVE_FORMS_KEY, JSON.stringify(forms))
    flushStore(store)
  } catch (error) {
    throw new Error(String(error))
  }
}

export function getActiveForms(context: common.Context): Array<ActiveFormRecord> {
  const store = openStore(context)
  return parseActiveForms(stringValue(store, ACTIVE_FORMS_KEY))
}
