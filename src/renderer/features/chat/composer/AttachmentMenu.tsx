import { File, Plus, Ticket } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useTranslation } from "react-i18next";

const item =
  "flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none data-highlighted:bg-hover data-disabled:opacity-40";

interface AttachmentMenuProps {
  disabled: boolean;
  onTicket?: (() => void) | undefined;
  onFile: () => void;
}

export function AttachmentMenu({
  disabled,
  onFile,
  onTicket,
}: AttachmentMenuProps) {
  const { t } = useTranslation();

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        type="button"
        disabled={disabled}
        aria-label={t("desk.attach")}
        className="grid size-8 shrink-0 place-items-center rounded-full hover:bg-white/10 disabled:opacity-40"
      >
        <Plus size={19} />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side="top"
          align="start"
          sideOffset={8}
          collisionPadding={8}
          className="z-50 min-w-40 rounded-xl border border-line bg-raised p-1 shadow-xl"
        >
          <DropdownMenu.Item className={item} onSelect={onFile}>
            <File size={15} />
            {t("desk.file")}
          </DropdownMenu.Item>
          <DropdownMenu.Item
            className={item}
            disabled={!onTicket}
            onSelect={() => onTicket?.()}
          >
            <Ticket size={15} />
            {t("desk.ticket")}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
