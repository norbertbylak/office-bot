export interface Revision {
  id: number;
  version: number;
}

export function revisionOf({ id, version }: Revision): Revision {
  return { id, version };
}
