export const protectionTypes = {
  patent: 'PATENT',
  pbr: 'PBR',
  'registered-design': 'REGISTERED_DESIGN',
  trademark: 'TRADEMARK',
  copyright: 'COPYRIGHT'
} as const;

export type ProtectionWorkflow = keyof typeof protectionTypes;

export function isProtectionWorkflow(value: string): value is ProtectionWorkflow {
  return Object.prototype.hasOwnProperty.call(protectionTypes, value);
}
