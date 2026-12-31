import { Text } from "react-native";
import { t } from "../strings";
import { Button } from "../ui/Controls";
import { shared } from "../ui/theme";

interface HistoryFooterProps {
  hasMore: boolean;
  busy: boolean;
  error: string;
  loadMore: () => Promise<void>;
}

export function HistoryFooter({
  hasMore,
  busy,
  error,
  loadMore,
}: HistoryFooterProps) {
  return (
    <>
      {hasMore && (
        <Button
          title={t.older}
          disabled={busy}
          onPress={() => void loadMore()}
        />
      )}
      {!!error && <Text style={shared.error}>{error}</Text>}
    </>
  );
}
