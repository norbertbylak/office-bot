import { toString } from "hast-util-to-string";
import { Check, Copy } from "lucide-react";
import { useState, type ComponentProps } from "react";
import type { ExtraProps } from "react-markdown";
import { useTranslation } from "react-i18next";
import { HtmlPreview } from "./HtmlPreview";

export function CodeBlock({
  node,
  children,
}: ComponentProps<"pre"> & ExtraProps) {
  const { t } = useTranslation();
  const [preview, setPreview] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">(
    "idle",
  );
  const code = node?.children[0];
  const classes =
    code?.type === "element" ? code.properties.className : undefined;
  const language = Array.isArray(classes)
    ? classes
        .find(
          (value): value is string =>
            typeof value === "string" && value.startsWith("language-"),
        )
        ?.slice(9)
    : undefined;
  const source = code ? toString(code).replace(/\n$/, "") : "";
  const supportsPreview =
    language?.toLowerCase() === "html" || language?.toLowerCase() === "htm";
  async function copy() {
    try {
      await navigator.clipboard.writeText(source);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }
  const action =
    "inline-flex h-7 shrink-0 items-center gap-1.5 rounded px-2 hover:bg-hover hover:text-ink";
  let copyLabel: string = t("markdown.copy");
  if (copyState === "copied") {
    copyLabel = t("markdown.copied");
  }
  if (copyState === "failed") {
    copyLabel = t("markdown.copyFailed");
  }

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-rail">
      <div className="flex flex-wrap items-center gap-1 border-b border-line bg-raised px-2 py-1 text-xs text-muted">
        <span className="mr-auto min-w-0 truncate px-1 font-mono">
          {language || t("markdown.code")}
        </span>
        {supportsPreview && (
          <button
            type="button"
            className={action + " aria-pressed:bg-hover aria-pressed:text-ink"}
            aria-pressed={preview}
            onClick={() => setPreview(!preview)}
          >
            {t("markdown.preview")}
          </button>
        )}
        <button
          type="button"
          className={action}
          onClick={() => void copy()}
          onBlur={() => setCopyState("idle")}
        >
          {copyState === "copied" ? <Check size={13} /> : <Copy size={13} />}
          <span aria-live="polite">{copyLabel}</span>
        </button>
      </div>
      {preview && supportsPreview ? (
        <HtmlPreview source={source} />
      ) : (
        <pre
          dir="ltr"
          className="overflow-x-auto px-3 py-2.5 font-mono text-xs leading-relaxed whitespace-pre"
        >
          {children}
        </pre>
      )}
    </div>
  );
}
