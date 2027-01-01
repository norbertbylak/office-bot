import { useState } from "react";
import { Image, StyleSheet, Text } from "react-native";
import type { OfficeClient } from "@office-bot/client";
import type { SharedPreview } from "../../../src/shared/workspace/files";
import { Button } from "../ui/Controls";
import { shared } from "../ui/theme";
import { t, explain } from "../strings";

export { Uploads } from "./TicketFiles";

interface FilesProps {
  files: { id: number; name: string }[];
  owner?: number;
  client: OfficeClient;
}

export function Files({ files, owner, client }: FilesProps) {
  const [preview, setPreview] = useState<SharedPreview>();
  const [error, setError] = useState("");
  async function open(id: number, name: string) {
    setError("");
    setPreview(undefined);
    try {
      const result = owner
        ? await client.call("previewTicketFile", [owner, id])
        : await client.call("previewSharedFile", [name]);
      setPreview(result as SharedPreview);
    } catch (error) {
      setError(explain(error));
    }
  }

  return (
    <>
      {files.map((file) => (
        <Button
          title={file.name}
          key={file.id}
          icon="file"
          onPress={() => void open(file.id, file.name)}
        />
      ))}
      {!!error && <Text style={shared.error}>{error}</Text>}
      {preview && (
        <>
          {preview.kind === "image" ? (
            <Image
              resizeMode="contain"
              style={styles.image}
              source={{ uri: preview.content }}
            />
          ) : (
            <Text selectable style={shared.text}>
              {"content" in preview ? preview.content : preview.kind}
            </Text>
          )}
          <Button title={t.back} onPress={() => setPreview(undefined)} />
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({ image: { width: "100%", height: 280 } });
