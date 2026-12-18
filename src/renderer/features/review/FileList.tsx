import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Check,
  FileCode2,
  FileMinus2,
  FilePlus2,
  FileJson,
  FileText,
  Search,
  MessageSquare,
} from "lucide-react";
import type { ChangeCount, FileChange } from "#shared/chat/review";
import { folderName } from "../../shared/workspace/workspaceLabel";
import type { ReviewNote } from "./diff/lines";

export function Stats({ added, removed }: ChangeCount) {
  return (
    <span className="inline-flex shrink-0 gap-1.5 font-mono text-xs font-medium tabular-nums">
      <span className="text-review-plus">+{added}</span>
      <span className="text-review-minus">−{removed}</span>
    </span>
  );
}

interface FileListProps {
  files: FileChange[];
  selected: FileChange;
  viewed: string[];
  notes: ReviewNote[];
  onSelect: (file: FileChange) => void;
}

function FileIcon({ file }: { file: FileChange }) {
  if (file.status === "created") {
    return <FilePlus2 className="text-review-plus" />;
  }
  if (file.status === "deleted") {
    return <FileMinus2 className="text-review-minus" />;
  }
  if (file.path.endsWith(".json")) {
    return <FileJson className="text-accent" />;
  }
  if (/\.(md|txt)$/.test(file.path)) {
    return <FileText className="text-muted" />;
  }

  return (
    <FileCode2
      className={
        /\.(css|scss|tsx|jsx)$/.test(file.path)
          ? "text-lilac"
          : "text-review-blue"
      }
    />
  );
}

export function FileList({
  files,
  selected,
  viewed,
  notes,
  onSelect,
}: FileListProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const matches = files.filter(({ path }) =>
    path.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <nav
      aria-label={t("review.files")}
      className="flex min-h-0 flex-col gap-2 overflow-hidden p-2"
    >
      <label className="m-1 flex shrink-0 items-center gap-2 rounded-lg border border-line bg-panel px-2.5 py-2 text-muted focus-within:border-accent/70">
        <Search size={15} />
        <input
          type="search"
          aria-label={t("review.filter")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="min-w-0 flex-1 text-[13px] text-ink placeholder:text-muted focus-visible:outline-none"
          placeholder={t("review.filter")}
        />
      </label>
      <div className="review-scroll space-y-0.5 overflow-auto">
        {matches.map((file) => {
          const { path } = file;
          const name = folderName(path);
          const directory = path.slice(0, -name.length).replace(/\/$/, "");
          const done = viewed.includes(path);
          const hasNote = notes.some((n) => n.path === path);

          return (
            <button
              type="button"
              key={path}
              aria-current={selected === file}
              title={path}
              className="flex w-full items-start gap-2 rounded-lg border border-transparent px-2.5 py-2.5 text-left hover:bg-raised aria-current:border-line aria-current:bg-raised"
              onClick={() => onSelect(file)}
            >
              <span className="mt-0.5 shrink-0 [&_svg]:size-4">
                {done ? (
                  <Check
                    className="text-review-plus"
                    aria-label={t("review.viewed")}
                  />
                ) : (
                  <FileIcon file={file} />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span
                    className={
                      "truncate text-[13px] font-medium " +
                      (done ? "text-muted" : "")
                    }
                  >
                    {name}
                  </span>
                  {hasNote && (
                    <MessageSquare className="shrink-0 text-accent" size={12} />
                  )}
                </span>
                {directory && (
                  <span className="mt-0.5 block truncate text-[11px] text-muted">
                    {directory}
                  </span>
                )}
              </span>
              <span className="text-xs leading-5 text-muted">
                {file.unavailable ? (
                  t(`review.${file.unavailable}Label`)
                ) : (
                  <Stats {...file} />
                )}
              </span>
            </button>
          );
        })}
        {!matches.length && (
          <p className="p-3 text-center text-sm text-muted">
            {t("review.noMatches")}
          </p>
        )}
      </div>
    </nav>
  );
}
