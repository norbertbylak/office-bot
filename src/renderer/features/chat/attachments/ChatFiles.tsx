import { File, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ChatFile } from "#shared/chat/conversation";

interface ChatFilesProps {
  files: ChatFile[];
  disabled?: boolean;
  onRemove?: (id: string) => void;
}

export function ChatFiles({ files, disabled, onRemove }: ChatFilesProps) {
  const { t } = useTranslation();

  return (
    <ul aria-label={t("desk.files")} className="flex flex-wrap gap-1.5">
      {files.map((file) => (
        <li
          key={file.id}
          className="flex min-w-0 max-w-full items-center gap-2 rounded-xl border border-line bg-raised px-2.5 py-1.5 text-xs"
        >
          <File size={15} className="shrink-0 text-muted" />
          <span className="truncate" title={file.name}>
            {file.name}
          </span>
          {onRemove && (
            <button
              type="button"
              disabled={disabled}
              aria-label={t("desk.removeFile", { name: file.name })}
              onClick={() => onRemove(file.id)}
              className="grid size-6 shrink-0 place-items-center rounded-full text-muted hover:bg-hover hover:text-ink"
            >
              <X size={13} />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
