export interface SharedFile {
  path: string;
  size: number;
  modified: number;
}

export interface SharedListing {
  files: SharedFile[];
  incomplete: boolean;
}

export type SharedPreview =
  | { kind: "text" | "markdown" | "image"; content: string }
  | { kind: "unsupported" }
  | { kind: "large" };
