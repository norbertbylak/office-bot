import { useTranslation } from "react-i18next";
import { DeleteButton, type DeleteResult } from "../../ui/DeleteButton";

interface DeleteAgentProps {
  name: string;
  onConfirm: () => Promise<DeleteResult>;
}

export function DeleteAgent({ name, onConfirm }: DeleteAgentProps) {
  const { t } = useTranslation();

  return (
    <DeleteButton
      name={name}
      label={t("removal.agent", { name })}
      description={t("removal.agentDetail")}
      onConfirm={onConfirm}
    />
  );
}
