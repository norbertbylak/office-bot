import { useEffect, useState } from "react";
import { FileText, Paperclip, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { TicketFile } from "#shared/work/tickets";
import type { Drafts, FileDraftKey } from "#shared/workspace/drafts";
import { Button, IconButton } from "../../../ui/Controls";
import { FilePreviewTrigger } from "../../../shared/files/PreviewContents";

type FileOwner = number | FileDraftKey;
interface FilesProps {
  owner: FileOwner;
  files: TicketFile[];
  uploads?: TicketFile[];
  draftKey?: FileDraftKey;
  onRemove?: ((file: TicketFile, staged: boolean) => void) | undefined;
}

interface ThumbnailProps {
  owner: FileOwner;
  file: TicketFile;
}

function Thumbnail({ owner, file }: ThumbnailProps) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!/\.(?:png|jpe?g|gif|webp)$/i.test(file.name)) {
      return;
    }
    let active = true;
    void window.officeBot
      .previewTicketFile(owner, file.id, true)
      .then((value) => {
        if (active && value.kind === "image") {
          setUrl(value.content);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [owner, file.id, file.name]);

  return url ? (
    <img src={url} alt="" className="size-full object-contain" />
  ) : (
    <FileText size={24} className="text-muted" />
  );
}

export function TicketFiles({
  owner,
  files,
  uploads = [],
  draftKey,
  onRemove,
}: FilesProps) {
  const { t } = useTranslation();
  const items = [...files, ...uploads];
  if (!items.length) {
    return null;
  }

  return (
    <section className="space-y-2 text-sm">
      <h3 className="text-xs font-medium text-muted">{t("desk.files")}</h3>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-2">
        {items.map((file) => {
          const staged = uploads.includes(file);
          const source = staged && draftKey ? draftKey : owner;

          return (
            <div
              key={file.id}
              className="relative overflow-hidden rounded-lg border border-line bg-stage"
            >
              <FilePreviewTrigger
                name={file.name}
                read={() => window.officeBot.previewTicketFile(source, file.id)}
              >
                <button
                  type="button"
                  className="block w-full rounded-[inherit] text-left hover:bg-hover focus-visible:-outline-offset-2"
                >
                  <span className="flex h-20 items-center justify-center bg-raised">
                    <Thumbnail file={file} owner={source} />
                  </span>
                  <span className="block px-2 py-1.5 text-xs wrap-anywhere">
                    {file.name}
                  </span>
                </button>
              </FilePreviewTrigger>
              {onRemove && (
                <IconButton
                  type="button"
                  label={t("desk.removeFile", { name: file.name })}
                  className="absolute top-1 right-1 bg-panel"
                  onClick={() => onRemove(file, staged)}
                >
                  <X />
                </IconButton>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

interface AttachProps {
  draftKey: FileDraftKey;
  draft: Drafts[FileDraftKey];
  disabled: boolean;
  onChoosing: (choosing: boolean) => void;
  onUploads: (files: TicketFile[]) => void;
}

export function AttachFiles({
  draftKey,
  draft,
  disabled,
  onChoosing,
  onUploads,
}: AttachProps) {
  const { t } = useTranslation();
  const [fileError, setFileError] = useState(false);

  async function chooseFiles() {
    onChoosing(true);
    setFileError(false);
    try {
      const files = await window.officeBot.chooseTicketFiles(draftKey, draft);
      if (files.length) {
        onUploads([...(draft.uploads ?? []), ...files]);
      }
    } catch {
      setFileError(true);
    } finally {
      onChoosing(false);
    }
  }

  return (
    <div className="space-y-2">
      <Button
        disabled={disabled}
        title={t("jobs.fileLimit")}
        onClick={() => void chooseFiles()}
      >
        <Paperclip />
        {t("desk.attach")}
      </Button>
      {fileError && (
        <p role="alert" className="text-xs text-accent">
          {t("desk.fileError")} {t("jobs.fileLimit")}
        </p>
      )}
    </div>
  );
}
