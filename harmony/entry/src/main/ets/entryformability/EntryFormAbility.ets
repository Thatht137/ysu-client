import { Want } from '@kit.AbilityKit'
import { formBindingData, formInfo, formProvider, FormExtensionAbility } from '@kit.FormKit'
import {
  findDeclarationByFormName,
  getActiveForms,
  readWidgetState,
  registerActiveForm,
  unregisterActiveForm,
  WidgetDeclaration,
} from '../widgets/WidgetStore'
import { buildExamCardData, buildScheduleCardData } from '../widgets/WidgetFormatter'

export default class EntryFormAbility extends FormExtensionAbility {
  onAddForm(want: Want): formBindingData.FormBindingData {
    const parameters = want.parameters
    const formId = parameters?.[formInfo.FormParam.IDENTITY_KEY]
    const formName = parameters?.[formInfo.FormParam.NAME_KEY]
    const dimension = parameters?.[formInfo.FormParam.DIMENSION_KEY]
    if (typeof formId !== 'string' || typeof formName !== 'string') {
      throw new Error('Form identity and name are required')
    }
    const declaration = findDeclarationByFormName(formName)
    if (declaration === null) throw new Error(`Unknown form: ${formName}`)
    const normalizedDimension = typeof dimension === 'number' ? dimension : declaration.defaultDimension
    registerActiveForm(this.context, formId, formName, normalizedDimension)
    return formBindingData.createFormBindingData(this.cardData(declaration))
  }

  onUpdateForm(formId: string): void {
    const active = getActiveForms(this.context).find((form) => form.formId === formId)
    if (active === undefined) return
    const declaration = findDeclarationByFormName(active.formName)
    if (declaration === null) return
    formProvider.updateForm(formId, formBindingData.createFormBindingData(this.cardData(declaration)))
      .catch(() => {})
  }

  onRemoveForm(formId: string): void {
    unregisterActiveForm(this.context, formId)
  }

  onAcquireFormState(want: Want): formInfo.FormState {
    return formInfo.FormState.READY
  }

  private cardData(declaration: WidgetDeclaration): Object {
    const state = readWidgetState(this.context, declaration.id)
    if (declaration.id === 'schedule') return buildScheduleCardData(state, false)
    if (declaration.id === 'tomorrow') return buildScheduleCardData(state, true)
    return buildExamCardData(state, declaration.id === 'exam-compact')
  }
}
