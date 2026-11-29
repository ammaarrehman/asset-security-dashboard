/** Controlled forms supply their draft state. Uncontrolled forms use native reset values. */
export function hasWorkspaceDraft() {
  const forms = document.querySelectorAll<HTMLFormElement>('form[data-workspace-draft], form[data-workspace-form]')
  return Array.from(forms).some((form) => {
    if (form.dataset.workspaceDraft === 'true' || form.getAttribute('aria-busy') === 'true') return true
    const uncontrolled = form.hasAttribute('data-workspace-form')
    return Array.from(form.elements).some((field) => {
      if (field instanceof HTMLInputElement) return field.validity.badInput || (uncontrolled && field.value !== field.defaultValue)
      if (!uncontrolled) return false
      if (field instanceof HTMLTextAreaElement) return field.value !== field.defaultValue
      if (field instanceof HTMLSelectElement) {
        const options = Array.from(field.options)
        const initial = options.find((option) => option.defaultSelected) ?? options.find((option) => !option.disabled)
        return field.selectedOptions[0] !== initial
      }
      return false
    })
  })
}
