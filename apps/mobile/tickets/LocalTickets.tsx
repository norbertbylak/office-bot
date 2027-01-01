import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { ticketLimits } from "../../../src/shared/work/tickets";
import {
  draftQuestion,
  useDraft,
  type Drafts,
  type TicketDraftKey,
} from "../drafts";
import { t } from "../strings";
import { Button, Field } from "../ui/Controls";
import { shared } from "../ui/theme";

interface LocalTicketProps {
  drafts: Drafts;
  draftKey: TicketDraftKey;
  discard: () => void;
}

function LocalTicket({ drafts, draftKey, discard }: LocalTicketProps) {
  const [saved, save] = useDraft(drafts, draftKey);
  if (!saved) {
    return null;
  }
  const [, id, revision] = draftKey.split(":");
  const question = draftQuestion(draftKey);
  const isAnswer = draftKey.startsWith("reply:") && revision !== "comment";

  return (
    <View style={shared.card}>
      <Text style={shared.name}>
        {id === "new" ? t.newTicket : "TASK-" + id}
        {revision && revision !== "comment" && " · v" + revision}
      </Text>
      {"draft" in saved ? (
        <>
          <Field
            placeholder={t.title}
            value={saved.draft.title}
            maxLength={ticketLimits.title}
            onChangeText={(title) =>
              save({ ...saved, draft: { ...saved.draft, title } })
            }
          />
          <Field
            multiline
            placeholder={t.description}
            value={saved.draft.description}
            maxLength={ticketLimits.description}
            onChangeText={(description) =>
              save({ ...saved, draft: { ...saved.draft, description } })
            }
          />
        </>
      ) : (
        <>
          <Text style={shared.caption}>{question ?? t.comment}</Text>
          <Field
            multiline
            placeholder={isAnswer ? t.answer : t.comment}
            value={saved.comment}
            maxLength={ticketLimits.comment}
            onChangeText={(comment) => save({ ...saved, comment })}
          />
        </>
      )}
      <Button title={t.discard} icon="trash-2" onPress={discard} />
    </View>
  );
}

// Before the first board read, only edit text under its original revision key.
// Decisions and retries stay with the live ticket and its permission checks.
export function LocalTickets({ drafts }: { drafts: Drafts }) {
  const [keys, setKeys] = useState(() => drafts.ticketDraftKeys());

  return (
    <ScrollView
      contentContainerStyle={shared.body}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={shared.title}>{t.tickets}</Text>
      <Text style={shared.label}>{t.localDrafts}</Text>
      {drafts.get("pending") && <Text style={shared.error}>{t.unknown}</Text>}
      {!keys.length && <Text style={shared.caption}>{t.noDrafts}</Text>}
      {keys.map((key) => (
        <LocalTicket
          key={key}
          drafts={drafts}
          draftKey={key}
          discard={() => {
            drafts.set(key, undefined);
            setKeys((current) => current.filter((k) => k !== key));
          }}
        />
      ))}
    </ScrollView>
  );
}
