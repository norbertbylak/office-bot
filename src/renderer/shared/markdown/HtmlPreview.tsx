import DOMPurify from "dompurify";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

function previewDocument(source: string) {
  const markup = DOMPurify.sanitize(source, {
    ALLOWED_TAGS: [
      "address",
      "article",
      "aside",
      "b",
      "blockquote",
      "br",
      "caption",
      "code",
      "dd",
      "del",
      "details",
      "div",
      "dl",
      "dt",
      "em",
      "figcaption",
      "figure",
      "footer",
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "header",
      "hr",
      "i",
      "li",
      "main",
      "mark",
      "nav",
      "ol",
      "p",
      "pre",
      "s",
      "section",
      "small",
      "span",
      "strong",
      "style",
      "sub",
      "summary",
      "sup",
      "table",
      "tbody",
      "td",
      "th",
      "thead",
      "tr",
      "u",
      "ul",
    ],
    ALLOWED_ATTR: [
      "class",
      "id",
      "style",
      "dir",
      "lang",
      "start",
      "colspan",
      "rowspan",
      "open",
    ],
    ALLOW_DATA_ATTR: false,
    FORCE_BODY: true,
    FORBID_CONTENTS: ["title", "script", "iframe", "template", "noscript"],
  });

  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><style>:root{color-scheme:light}body{background:white;color:black;overflow-wrap:anywhere}</style>${markup}`;
}

export function HtmlPreview({ source }: { source: string }) {
  const { t } = useTranslation();
  const document = useMemo(() => previewDocument(source), [source]);

  return (
    <iframe
      title={t("markdown.preview")}
      sandbox=""
      referrerPolicy="no-referrer"
      srcDoc={document}
      className="block h-48 w-full border-0 bg-white"
    />
  );
}
