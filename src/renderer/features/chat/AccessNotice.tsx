import { FolderLock } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Assignment } from "#shared/office/team";
import type { AccessRequest, ThreadAddress } from "#shared/workspace/locations";

interface AccessNoticeProps {
  requests: AccessRequest[];
  assignments: readonly Assignment[];
  currentThread: string | undefined;
  onChat: (address: ThreadAddress) => void;
}

export function AccessNotice({
  requests,
  assignments,
  currentThread,
  onChat,
}: AccessNoticeProps) {
  const { t } = useTranslation();
  const waiting = requests.find((request) => request.thread !== currentThread);
  const target = assignments.find(
    ({ agent }) => agent.id === waiting?.targetId,
  );
  if (!waiting || !target) {
    return null;
  }

  return (
    <button
      type="button"
      className="mx-3 mt-2 flex items-center gap-2 rounded-xl bg-accent/10 px-3 py-2 text-left text-xs text-accent hover:bg-accent/20"
      onClick={() => onChat(waiting)}
    >
      <FolderLock size={15} />
      {waiting.operation === "officeAction" ||
      waiting.operation === "deleteTickets"
        ? t(`access.${waiting.operation}`)
        : t("access.request", { name: target.agent.name })}
    </button>
  );
}
