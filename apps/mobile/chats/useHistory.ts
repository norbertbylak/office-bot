import { useState } from "react";
import { explain } from "../strings";

interface Page<T> {
  rows: T[];
  more: boolean;
}

// Live updates can overlap the last loaded page. Prefer the latest version of a row.
export function useHistory<T extends { id: string }>(
  recent: T[],
  more: boolean,
  load: (before: string) => Promise<Page<T>>,
) {
  const [older, setOlder] = useState<Page<T>>({ rows: [], more: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const seen = new Set<string>();
  const rows = [...recent, ...older.rows].filter(({ id }) => {
    if (seen.has(id)) {
      return false;
    }
    seen.add(id);

    return true;
  });

  async function loadMore() {
    const cursor = rows.at(-1)?.id;
    if (!cursor || busy) {
      return;
    }
    setBusy(true);
    try {
      const page = await load(cursor);
      setOlder({ rows: [...rows, ...page.rows], more: page.more });
      setError("");
    } catch (error) {
      setError(explain(error));
    } finally {
      setBusy(false);
    }
  }

  return { rows, busy, error, hasMore: more && older.more, loadMore };
}
