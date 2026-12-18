export type MemoryScope = "project" | "agent";

export interface NewFact {
  text: string;
  scope: MemoryScope;
}

export interface Memory extends NewFact {
  id: number;
  source: string;
}
