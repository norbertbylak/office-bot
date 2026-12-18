import {
  createContext,
  useContext,
  useState,
  type ComponentProps,
  type ComponentType,
  type ReactElement,
} from "react";
import { FileText, ImageIcon, Ticket as TicketIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Ticket } from "#shared/work/tickets";

interface ReplyNavigation {
  openFile: (path: string) => void;
  findTicket: (id: number) => Ticket | undefined;
  openTicket: (ticket: Ticket) => void;
}

export const ReplyNavigation = createContext<
  | ReplyNavigation
  | {
      documentPath?: string;
      FilePreview: ComponentType<{ path: string; children: ReactElement }>;
    }
  | null
>(null);

// The CLI may emit an absolute Markdown URL. Only use its relative key to
// select a listed file in the current office, never open the original URL.
export function sharedKey(href: string, documentPath?: string) {
  const relative = href.split(/[?#]/, 1)[0]!;
  if (!relative || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(relative)) {
    return;
  }
  const explicit = /^(?:\/(?:.*?\/)?|\.\/)?Shared\/(.+)$/.exec(relative);
  if (!explicit && (!documentPath || relative.startsWith("/"))) {
    return;
  }
  const parts = explicit ? [] : documentPath!.split("/").slice(0, -1);
  try {
    for (const raw of (explicit?.[1] ?? relative).split("/")) {
      if (!explicit && raw === ".") {
        continue;
      }
      if (!explicit && raw === "..") {
        if (!parts.pop()) {
          return;
        }
        continue;
      }
      const part = decodeURIComponent(raw);
      if (
        !part ||
        part.startsWith(".") ||
        part.includes("/") ||
        part.includes("\\") ||
        part.includes("\0")
      ) {
        return;
      }
      parts.push(part);
    }

    return parts.length ? parts.join("/") : undefined;
  } catch {
    return;
  }
}

const cardStyle =
  "inline-flex max-w-full items-center gap-1.5 rounded-lg border border-line bg-raised px-2 py-1 align-middle text-xs font-medium text-ink enabled:hover:bg-hover disabled:text-muted";

export function ReplyLink({ href, children }: ComponentProps<"a">) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const navigation = useContext(ReplyNavigation);
  if (navigation && href) {
    const report = "documentPath" in navigation && navigation.documentPath;
    const path = sharedKey(href, report || undefined);
    if (path) {
      const Icon = /\.(png|jpe?g|gif|webp)$/i.test(path) ? ImageIcon : FileText;
      const card = (
        <button
          type="button"
          className={cardStyle}
          title={"Shared/" + path}
          onClick={
            "openFile" in navigation
              ? () => navigation.openFile(path)
              : undefined
          }
        >
          <Icon size={15} aria-hidden="true" className="shrink-0 text-accent" />
          <span className="truncate">
            {report && children
              ? children
              : path.slice(path.lastIndexOf("/") + 1)}
          </span>
        </button>
      );

      return "FilePreview" in navigation ? (
        <navigation.FilePreview path={path}>{card}</navigation.FilePreview>
      ) : (
        card
      );
    }
    const match = /^(?:#|\.\/)?TASK-([1-9]\d*)$/.exec(href);
    if (match && "findTicket" in navigation) {
      const ticket = navigation.findTicket(Number(match[1]));

      return (
        <button
          type="button"
          className={cardStyle}
          disabled={!ticket}
          title={ticket?.title ?? t("markdown.ticketUnavailable")}
          onClick={() => ticket && navigation.openTicket(ticket)}
        >
          <TicketIcon size={15} aria-hidden="true" className="shrink-0" />
          TASK-{match[1]}
        </button>
      );
    }
  }
  if (!href || !/^https?:\/\//i.test(href)) {
    return <span>{children}</span>;
  }

  return (
    <>
      <a
        href={href}
        onClick={(event) => {
          event.preventDefault();
          void window.officeBot
            .openWebLink(href)
            .then(() => setFailed(false))
            .catch(() => setFailed(true));
        }}
      >
        {children}
      </a>
      {failed && <span role="alert"> {t("markdown.linkFailed")}</span>}
    </>
  );
}
