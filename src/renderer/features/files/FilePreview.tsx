import { useCallback, useState } from "react";
import { Dialog, DropdownMenu } from "radix-ui";
import {
  Check,
  Copy,
  FolderOpen,
  MessageCirclePlus,
  X,
  Maximize2,
  Ellipsis,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { PreviewDialogContent } from "../../shared/files/PreviewDialogContent";
import { PreviewContents } from "../../shared/files/PreviewContents";
import { useWorkspaceQuery } from "../../shared/workspace/useWorkspaceQuery";
import { Button, IconButton } from "../../ui/Controls";

const actionStyle =
  "flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none data-highlighted:bg-hover";

interface FilePreviewProps {
  path: string;
  metadata: string;
  recipient: string;
  onClose: () => void;
  onDraft: () => void;
}

export function FilePreview({
  path,
  metadata,
  recipient,
  onClose,
  onDraft,
}: FilePreviewProps) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const read = useCallback(
    () => window.officeBot.previewSharedFile(path),
    [path],
  );
  const { data, failed } = useWorkspaceQuery("files", read);
  const reference = "Shared/" + path;

  async function copy() {
    try {
      await navigator.clipboard.writeText(reference);
      setCopied(true);
      setError("");
    } catch {
      setError(t("markdown.copyFailed"));
    }
  }

  function showFolder() {
    void window.officeBot
      .showSharedFolder(path)
      .catch(() => setError(t("files.missing")));
  }

  return (
    <article className="flex min-h-0 min-w-0 flex-1 flex-col rounded-2xl border border-line bg-panel motion-safe:animate-space-in">
      <header className="flex flex-wrap items-start gap-1 border-b border-line p-2 @md:gap-2 @md:p-3">
        <IconButton label={t("files.back")} onClick={onClose}>
          <X />
        </IconButton>
        <div className="order-last w-full min-w-0 px-1 pb-1 @md:order-none @md:flex-1 @md:pt-1">
          <h2
            title={reference}
            className="line-clamp-2 text-sm font-medium wrap-anywhere select-text"
          >
            {reference}
          </h2>
          <p className="mt-1 truncate text-xs text-muted">{metadata}</p>
        </div>
        <Dialog.Root>
          <Dialog.Trigger asChild>
            <IconButton
              className="ml-auto"
              label={t("files.expand")}
              disabled={!data || failed}
            >
              <Maximize2 />
            </IconButton>
          </Dialog.Trigger>
          <PreviewDialogContent name={reference}>
            {data && !failed ? (
              <PreviewContents preview={data} path={path} />
            ) : (
              t("files.missing")
            )}
          </PreviewDialogContent>
        </Dialog.Root>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <IconButton label={t("files.actions")}>
              <Ellipsis />
            </IconButton>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="end"
              sideOffset={5}
              collisionPadding={8}
              className="z-40 min-w-40 rounded-xl border border-line bg-raised p-1 shadow-xl"
            >
              <DropdownMenu.Item
                className={actionStyle}
                onSelect={() => void copy()}
              >
                {copied ? (
                  <Check size={15} className="text-usage" />
                ) : (
                  <Copy size={15} />
                )}{" "}
                {t(copied ? "files.copied" : "files.copy")}
              </DropdownMenu.Item>
              <DropdownMenu.Item className={actionStyle} onSelect={showFolder}>
                <FolderOpen size={15} /> {t("files.show")}
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </header>
      <div className="min-h-0 flex-1 overflow-auto p-3 @md:p-5 text-sm leading-relaxed select-text scrollbar-none @3xl:p-7">
        {(failed || error) && (
          <p className="text-coral" role="alert">
            {error || t("files.missing")}
          </p>
        )}
        {!failed &&
          (data ? (
            <PreviewContents preview={data} path={path} />
          ) : (
            <p>{t("live.loading")}</p>
          ))}
      </div>
      <footer className="flex justify-end border-t border-line p-3">
        <Button
          className="max-w-full"
          title={recipient}
          disabled={failed || !data}
          onClick={onDraft}
        >
          <MessageCirclePlus className="shrink-0 text-accent" />
          <span className="truncate">
            {t("files.addToChat")}
            <span className="hidden @lg:inline"> · {recipient}</span>
          </span>
        </Button>
      </footer>
    </article>
  );
}
