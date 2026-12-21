import { useCallback, useState, type ReactElement } from "react";
import { Dialog } from "radix-ui";
import { useWorkspaceQuery } from "../workspace/useWorkspaceQuery";
import { ReplyNavigation } from "../markdown/ReplyLink";
import { PreviewDialogContent } from "./PreviewDialogContent";
import { useTranslation } from "react-i18next";
import type { SharedPreview } from "#shared/workspace/files";
import { MarkdownReply } from "../markdown/MarkdownReply";

interface PreviewContentsProps {
  preview: SharedPreview;
  path?: string | undefined;
}

export function PreviewContents({ preview, path }: PreviewContentsProps) {
  const { t } = useTranslation();
  const [broken, setBroken] = useState(false);

  if (preview.kind === "large") {
    return <p>{t("files.large")}</p>;
  }
  if (preview.kind === "unsupported" || broken) {
    return <p>{t("files.unsupported")}</p>;
  }
  if (preview.kind === "image") {
    return (
      <img
        alt=""
        className="mx-auto max-h-full rounded-lg object-contain"
        src={preview.content}
        onError={() => setBroken(true)}
      />
    );
  }
  if (!preview.content) {
    return <p>{t("files.blank")}</p>;
  }
  if (preview.kind === "markdown") {
    return (
      <ReplyNavigation.Provider
        value={
          path ? { FilePreview: SharedFilePreview, documentPath: path } : null
        }
      >
        <MarkdownReply text={preview.content} linkOfficeReferences={false} />
      </ReplyNavigation.Provider>
    );
  }

  return (
    <pre className="font-mono text-[13px] wrap-anywhere whitespace-pre-wrap">
      {preview.content}
    </pre>
  );
}

interface PreviewProps {
  name: string;
  path?: string | undefined;
  read: () => Promise<SharedPreview>;
  children: ReactElement;
}

function SelectedFile({ read, path }: Pick<PreviewProps, "read" | "path">) {
  const { t } = useTranslation();
  const { data, failed } = useWorkspaceQuery("files", read);
  if (failed) {
    return <p role="alert">{t("files.previewFailed")}</p>;
  }

  return data ? (
    <PreviewContents preview={data} path={path} />
  ) : (
    <p>{t("live.loading")}</p>
  );
}

export function FilePreviewTrigger({
  name,
  read,
  path,
  children,
}: PreviewProps) {
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>{children}</Dialog.Trigger>
      <PreviewDialogContent name={name}>
        <SelectedFile read={read} path={path} />
      </PreviewDialogContent>
    </Dialog.Root>
  );
}

interface SharedFilePreviewProps {
  path: string;
  children: ReactElement;
}

export function SharedFilePreview({ path, children }: SharedFilePreviewProps) {
  const read = useCallback(
    () => window.officeBot.previewSharedFile(path),
    [path],
  );

  return (
    <FilePreviewTrigger name={"Shared/" + path} path={path} read={read}>
      {children}
    </FilePreviewTrigger>
  );
}
