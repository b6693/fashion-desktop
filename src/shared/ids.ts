/** UUID generated in TypeScript (IdGenerator). Never a local numeric id. */
export type Uuid = string & { readonly __brand: 'Uuid' };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (value: string): value is Uuid => UUID_PATTERN.test(value);
