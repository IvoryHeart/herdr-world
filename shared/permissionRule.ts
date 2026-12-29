/** A digit would edit this permission pattern while its row has focus. */
export const editablePermissionRule = (label: string) =>
  /\bdon['’]t ask again for:/i.test(label);
