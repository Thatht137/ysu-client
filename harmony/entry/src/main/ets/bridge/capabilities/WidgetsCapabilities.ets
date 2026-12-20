import { common, Want } from '@kit.AbilityKit'
import { formBindingData, formProvider } from '@kit.FormKit'
import { CapabilityDescriptor, NativeCapability, optionalString, requiredString } from './NativeCapability'
import {
  ActiveFormRecord,
  clearWidgetData,
  findDeclarationById,
  getActiveForms,
  getWidgetDeclarations,
  readWidgetState,
  saveWidgetSettings,
  saveWidgetSnapshot,
  WidgetDeclaration,
} from '../../widgets/WidgetStore'
import { buildExamCardData, buildScheduleCardData } from '../../widgets/WidgetFormatter'

class EmptyResult {}

class AddedResult {
  readonly added: boolean

  constructor(added: boolean) {
    this.added = added
  }
}

class WidgetListItem {
  readonly id: string
  readonly provider: string
  readonly capability: string

  constructor(declaration: WidgetDeclaration) {
    this.id = declaration.id
    this.provider = declaration.provider
    this.capability = declaration.capability
  }
}

class WidgetListResult {
  readonly widgets: Array<WidgetListItem>

  constructor(widgets: Array<WidgetListItem>) {
    this.widgets = widgets
  }
}

function requiredObject(payload: Record<string, Object>, key: string): Record<string, Object> {
  const value = payload[key]
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`Missing '${key}'`)
  }
  return value as Record<string, Object>
}

function optionalObject(payload: Record<string, Object>, key: string): Record<string, Object> | undefined {
  const value = payload[key]
  if (value === undefined) return undefined
  return requiredObject(payload, key)
}

function resolveTargets(widgetIds: Array<string>): Array<WidgetDeclaration> {
  return widgetIds.map((widgetId: string) => {
    const declaration = findDeclarationById(widgetId)
    if (declaration === null) throw new Error(`Unknown native widget: ${widgetId}`)
    return declaration
  })
}

class HarmonyWidgetsController {
  private readonly context: common.UIAbilityContext

  constructor(context: common.UIAbilityContext) {
    this.context = context
  }

  list(): WidgetListResult {
    return new WidgetListResult(getWidgetDeclarations().map((declaration: WidgetDeclaration) =>
      new WidgetListItem(declaration)))
  }

  pin(widgetId: string): AddedResult {
    const declaration = findDeclarationById(widgetId)
    if (declaration === null) throw new Error(`Unknown native widget: ${widgetId}`)
    const want: Want = {
      bundleName: 'com.thatht137.fightingclub',
      abilityName: 'EntryFormAbility',
      parameters: {
        'ohos.extra.param.key.form_name': declaration.formName,
        'ohos.extra.param.key.module_name': 'entry',
        'ohos.extra.param.key.form_dimension': declaration.defaultDimension,
      },
    }
    try {
      formProvider.openFormManager(want)
      return new AddedResult(true)
    } catch (_) {
      return new AddedResult(false)
    }
  }

  async update(
    widgetIds: Array<string>,
    snapshot: Record<string, Object>,
    settings?: Record<string, Object>,
    snapshotGroup?: string,
  ): Promise<EmptyResult> {
    resolveTargets(widgetIds)
    saveWidgetSnapshot(this.context, widgetIds, snapshot, settings, snapshotGroup)
    await this.refresh(widgetIds)
    return new EmptyResult()
  }

  async settings(widgetIds: Array<string>, settings: Record<string, Object>): Promise<EmptyResult> {
    resolveTargets(widgetIds)
    saveWidgetSettings(this.context, widgetIds, settings)
    await this.refresh(widgetIds)
    return new EmptyResult()
  }

  async clear(widgetIds?: Array<string>): Promise<EmptyResult> {
    if (widgetIds !== undefined) resolveTargets(widgetIds)
    clearWidgetData(this.context, widgetIds)
    await this.refresh(widgetIds ?? getWidgetDeclarations().map((declaration: WidgetDeclaration) => declaration.id))
    return new EmptyResult()
  }

  async reconcile(): Promise<EmptyResult> {
    await this.refresh(getWidgetDeclarations().map((declaration: WidgetDeclaration) => declaration.id))
    return new EmptyResult()
  }

  private async refresh(widgetIds: Array<string>): Promise<void> {
    const targets = resolveTargets(widgetIds)
    const forms = new Map<string, ActiveFormRecord>()
    for (const form of getActiveForms(this.context)) forms.set(form.formId, form)
    try {
      const running = await formProvider.getPublishedRunningFormInfos()
      for (const form of running) {
        forms.set(form.formId, { formId: form.formId, formName: form.formName, dimension: form.dimension })
      }
    } catch (_) {
      // The persisted registry remains authoritative when running-form discovery is unavailable.
    }
    for (const declaration of targets) {
      const state = readWidgetState(this.context, declaration.id)
      const data = declaration.id === 'schedule'
        ? buildScheduleCardData(state, false)
        : declaration.id === 'tomorrow'
          ? buildScheduleCardData(state, true)
          : buildExamCardData(state, declaration.id === 'exam-compact')
      for (const form of forms.values()) {
        if (form.formName !== declaration.formName) continue
        try {
          await formProvider.updateForm(form.formId, formBindingData.createFormBindingData(data))
        } catch (_) {
          // A form may disappear between discovery and update.
        }
      }
    }
  }
}

export class WidgetsGenericCapability implements NativeCapability {
  readonly descriptor: CapabilityDescriptor = {
    id: 'widgets.generic',
    version: 1,
    methods: ['list', 'pin', 'update', 'settings', 'clear', 'reconcile'],
  }
  private readonly controller: HarmonyWidgetsController

  constructor(controller: HarmonyWidgetsController) {
    this.controller = controller
  }

  async invoke(method: string, payload: Record<string, Object>): Promise<Object> {
    if (method === 'list') return this.controller.list()
    if (method === 'pin') return this.controller.pin(requiredString(payload, 'widget'))
    if (method === 'update') {
      return await this.controller.update(
        [requiredString(payload, 'widget')],
        requiredObject(payload, 'snapshot'),
        optionalObject(payload, 'settings'),
        optionalString(payload, 'snapshotGroup'),
      )
    }
    if (method === 'settings') {
      const widget = optionalString(payload, 'widget')
      const widgetIds = widget !== undefined
        ? [widget]
        : getWidgetDeclarations().map((declaration: WidgetDeclaration) => declaration.id)
      return await this.controller.settings(widgetIds, requiredObject(payload, 'settings'))
    }
    if (method === 'clear') {
      const widget = optionalString(payload, 'widget')
      return await this.controller.clear(widget !== undefined ? [widget] : undefined)
    }
    if (method === 'reconcile') return await this.controller.reconcile()
    throw new Error(`Unsupported widgets.generic method: ${method}`)
  }
}

abstract class CompanionWidgetsCapability implements NativeCapability {
  abstract readonly descriptor: CapabilityDescriptor
  protected abstract readonly widgetIds: Array<string>
  protected abstract readonly snapshotGroup: string | undefined
  private readonly controller: HarmonyWidgetsController

  constructor(controller: HarmonyWidgetsController) {
    this.controller = controller
  }

  async invoke(method: string, payload: Record<string, Object>): Promise<Object> {
    if (method === 'sync') {
      return await this.controller.update(
        this.widgetIds,
        requiredObject(payload, 'snapshot'),
        optionalObject(payload, 'settings'),
        this.snapshotGroup,
      )
    }
    if (method === 'settings') {
      return await this.controller.settings(this.widgetIds, requiredObject(payload, 'settings'))
    }
    if (method === 'clear') return await this.controller.clear(this.widgetIds)
    throw new Error(`Unsupported ${this.descriptor.id} method: ${method}`)
  }
}

export class ScheduleWidgetsCapability extends CompanionWidgetsCapability {
  readonly descriptor: CapabilityDescriptor = {
    id: 'widgets.schedule',
    version: 1,
    methods: ['sync', 'settings', 'clear'],
  }
  protected readonly widgetIds: Array<string> = ['schedule', 'tomorrow']
  protected readonly snapshotGroup: string | undefined = 'schedule'
}

export function createWidgetCapabilities(context: common.UIAbilityContext): Array<NativeCapability> {
  const controller = new HarmonyWidgetsController(context)
  return [
    new WidgetsGenericCapability(controller),
    new ScheduleWidgetsCapability(controller),
    new ExamWidgetsCapability(controller),
  ]
}

export class ExamWidgetsCapability extends CompanionWidgetsCapability {
  readonly descriptor: CapabilityDescriptor = {
    id: 'widgets.exam',
    version: 1,
    methods: ['sync', 'settings', 'clear'],
  }
  protected readonly widgetIds: Array<string> = ['exam', 'exam-compact']
  protected readonly snapshotGroup: string | undefined = undefined
}
