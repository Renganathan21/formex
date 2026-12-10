/** Use the same server-controlled decision in the app and creator. Missing flags keep Form.io. */
export function isFormXEnabled(formId: string, enabledFormIds: readonly string[] = []): boolean {
  return formId.length > 0 && enabledFormIds.includes(formId);
}
