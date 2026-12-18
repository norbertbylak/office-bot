import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Braces,
  File,
  FileText,
  Files,
  FolderOpen,
  Image,
  MessageCircle,
  RefreshCw,
  Search,
  Sheet,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { Heading } from "../../shared/work/WorkUI";
import { useWorkspaceQuery } from "../../shared/workspace/useWorkspaceQuery";
import { Button, IconButton } from "../../ui/Controls";
import { FilePreview } from "./FilePreview";

interface FilesPageProps {
  initialPath: string | undefined;
  recipient: string;
  onDraft: (content: { text: string } | { reference: string }) => boolean;
}

function readFiles() {
  return window.officeBot.sharedFiles();
}

function fileIcon(path: string) {
  if (/\.(png|jpe?g|gif|webp)$/i.test(path)) {
    return <Image className="text-lilac" />;
  }
  if (/\.(md|markdown|txt|docx?|pdf)$/i.test(path)) {
    return <FileText className="text-accent" />;
  }
  if (/\.(xlsx?|csv|tsv)$/i.test(path)) {
    return <Sheet className="text-usage" />;
  }
  if (/\.(tsx?|jsx?|json|css|html|py|yml)$/i.test(path)) {
    return <Braces className="text-review-blue" />;
  }

  return <File className="text-muted" />;
}

function fileSize(bytes: number) {
  if (bytes < 1024) {
    return bytes + " B";
  }
  if (bytes < 1024 ** 2) {
    return Math.ceil(bytes / 1024) + " KB";
  }

  return (bytes / 1024 ** 2).toFixed(1) + " MB";
}

function EmptyFolder({ onDraft }: Pick<FilesPageProps, "onDraft">) {
  const { t } = useTranslation();

  return (
    <div className="m-auto flex max-w-sm flex-col items-center py-10 text-center">
      <div aria-hidden className="relative mb-5 h-24 w-28">
        <div className="absolute inset-2 rounded-full bg-sunrise/15 blur-xl" />
        <div className="absolute inset-x-3 bottom-2 h-14 -rotate-6 rounded-xl bg-pot before:absolute before:-top-2 before:left-0 before:h-4 before:w-10 before:rounded-t-lg before:bg-pot" />
        <div className="absolute top-3 left-7 h-16 w-14 rotate-6 rounded-lg bg-cream shadow-lg">
          <div className="m-2 h-1 w-6 rounded-full bg-pot/50" />
          <div className="m-2 h-1 rounded-full bg-pot/30" />
        </div>
        <div className="absolute inset-x-3 bottom-2 flex h-12 -rotate-6 items-center justify-center rounded-xl border-t border-cream/60 bg-linear-to-b from-honey to-sunrise shadow-lg">
          <span className="h-1.5 w-5 rounded-full bg-pot/80" />
        </div>
        <Sparkles className="absolute top-0 right-1 size-5 text-honey" />
      </div>
      <h2 className="text-lg font-semibold">{t("files.empty")}</h2>
      <p className="mt-1 mb-5 text-sm text-muted">{t("files.start")}</p>
      <button
        type="button"
        className="flex items-center gap-2 rounded-2xl border border-line bg-panel px-4 py-2 text-left text-[13px] text-accent transition-colors hover:bg-raised"
        onClick={() => onDraft({ text: t("files.example") })}
      >
        <MessageCircle className="size-4 shrink-0" />
        {t("files.example")}
      </button>
    </div>
  );
}

export function FilesPage({ initialPath, recipient, onDraft }: FilesPageProps) {
  const { t, i18n } = useTranslation();
  const { data, failed, refresh } = useWorkspaceQuery("files", readFiles);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(initialPath);
  const [notice, setNotice] = useState("");
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    window.addEventListener("focus", refresh);

    return () => window.removeEventListener("focus", refresh);
  }, [refresh]);

  const filter = query.trim().toLowerCase();
  const files = (data?.files ?? [])
    .filter(({ path }) => ("Shared/" + path).toLowerCase().includes(filter))
    .sort((a, b) => b.modified - a.modified || a.path.localeCompare(b.path));
  const active = files.find((file) => file.path === selected);
  const time = new Intl.DateTimeFormat(i18n.language, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  function insert(content: Parameters<FilesPageProps["onDraft"]>[0]) {
    const added = onDraft(content);
    setNotice(added ? "" : t("files.unavailable"));

    return added;
  }
  async function addFiles() {
    setAdding(true);
    setNotice("");
    try {
      const total = await window.officeBot.addSharedFiles();
      if (total === null) {
        return;
      }
      if (total) {
        setNotice(t("files.skipped", { total: String(total) }));
      }
      setQuery("");
      setSelected(undefined);
    } catch {
      setNotice(t("files.error"));
    } finally {
      setAdding(false);
    }
  }

  return (
    <section className="@container h-full overflow-y-auto scrollbar-none">
      <div className="mx-auto flex h-full max-w-6xl flex-col gap-3 px-3 py-4 pr-6 @md:gap-5 @md:px-8 @md:py-9">
        <div className={active ? "hidden @md:block" : "space-y-2"}>
          <Heading icon={Files} title={t("files.title")}>
            <IconButton
              label={t("files.refresh")}
              onClick={() => {
                setNotice("");
                refresh();
              }}
            >
              <RefreshCw />
            </IconButton>
            <Button
              onClick={() =>
                void window.officeBot
                  .showSharedFolder()
                  .catch(() => setNotice(t("files.error")))
              }
            >
              <FolderOpen />
              <span className="sr-only @md:not-sr-only">
                {t("files.folder")}
              </span>
            </Button>
            <Button
              tone="primary"
              disabled={adding}
              onClick={() => void addFiles()}
            >
              <Upload />
              <span className="sr-only @md:not-sr-only">{t("files.add")}</span>
            </Button>
          </Heading>
          <p className="text-[13px] text-muted">{t("files.intro")}</p>
        </div>
        {(notice || failed || data?.incomplete) && (
          <p role="status" className="text-sm text-accent">
            {notice || t(failed ? "files.error" : "files.incomplete")}
          </p>
        )}
        {data && selected && !active && (
          <p role="status" className="text-sm text-accent">
            {t("files.missing")}
          </p>
        )}
        {!data && !failed && (
          <p className="text-sm text-muted">{t("live.loading")}</p>
        )}
        {data && !data.files.length && <EmptyFolder onDraft={insert} />}
        {!!data?.files.length && (
          <div className="flex min-h-60 flex-1 gap-4">
            <div
              className={
                active
                  ? "hidden w-[34%] min-w-0 flex-col @3xl:flex"
                  : "flex w-full min-w-0 flex-col"
              }
            >
              <label className="flex items-center gap-2 rounded-xl border border-line bg-panel px-3 text-muted focus-within:border-accent">
                <Search size={16} className="shrink-0" />
                <input
                  type="text"
                  className="h-10 min-w-0 flex-1 text-sm text-ink outline-none!"
                  placeholder={t("files.search")}
                  aria-label={t("files.search")}
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setSelected(undefined);
                  }}
                />
                {query && (
                  <IconButton
                    label={t("files.clear")}
                    onClick={() => setQuery("")}
                  >
                    <X />
                  </IconButton>
                )}
              </label>
              <h2 className="flex items-center gap-2 px-1 pt-5 pb-2 text-xs font-medium text-muted">
                {t("files.latest")}
                <span className="rounded-full bg-raised px-2 py-0.5 tabular-nums">
                  {files.length}
                </span>
              </h2>
              <div className="space-y-1 overflow-y-auto p-1 scrollbar-none">
                {!files.length && (
                  <p className="py-10 text-center text-sm text-muted">
                    {t("files.none")}
                  </p>
                )}
                {files.map(({ path, size, modified }) => {
                  const split = path.lastIndexOf("/");
                  const name = path.slice(split + 1);
                  const folder =
                    split < 0 ? "Shared" : "Shared/" + path.slice(0, split);

                  return (
                    <button
                      key={path}
                      type="button"
                      title={"Shared/" + path}
                      aria-pressed={path === selected}
                      onClick={() => setSelected(path)}
                      className="flex w-full items-center gap-3 rounded-xl border border-transparent px-2 py-3 text-left transition-colors hover:bg-panel aria-pressed:border-accent/25 aria-pressed:bg-accent/10"
                    >
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-raised [&_svg]:size-5">
                        {fileIcon(path)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {name}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-muted">
                          {folder}
                        </span>
                      </span>
                      {!active && (
                        <span className="hidden text-right text-xs text-muted tabular-nums @md:block">
                          {time.format(modified)}
                          <span className="mt-1 block">{fileSize(size)}</span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
            {active && (
              <FilePreview
                key={active.path + ":" + active.modified}
                path={active.path}
                metadata={
                  time.format(active.modified) + " · " + fileSize(active.size)
                }
                onClose={() => setSelected(undefined)}
                recipient={recipient}
                onDraft={() => insert({ reference: "Shared/" + active.path })}
              />
            )}
          </div>
        )}
      </div>
    </section>
  );
}
