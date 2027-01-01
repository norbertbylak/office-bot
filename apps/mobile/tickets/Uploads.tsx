import { useState } from "react";
import { getDocumentAsync } from "expo-document-picker";
import { File } from "expo-file-system";
import { Image, StyleSheet, Text } from "react-native";
import { maxUploadBytes } from "@office-bot/shared";
import type { OfficeClient } from "@office-bot/client";
import type { SharedPreview } from "../../../src/shared/workspace/files";
import { Button } from "../ui/Controls";
import { shared } from "../ui/theme";
import { t, explain } from "../strings";
import type { Upload } from "../drafts";

interface UploadProps {
  disabled?: boolean;
  files?: Upload[];
  onChange: (files: Upload[]) => void;
}

export function Uploads({ files = [], onChange, disabled }: UploadProps) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function pick() {
    setBusy(true);
    setError("");
    try {
      const result = await getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: true,
      });
      if (!result.assets) {
        return;
      }
      const next = [...files];
      let total = files.reduce((sum, f) => sum + f.data.length * 0.75, 0);
      for (const item of result.assets) {
        const file = new File(item.uri);
        total += file.size;
        if (total > maxUploadBytes) {
          setError(t.fileSize);

          return;
        }
        next.push({ name: item.name, data: await file.base64() });
      }
      onChange(next);
    } catch (error) {
      setError(explain(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {files.map((file, i) => (
        <Button
          key={
            file.name +
            files.slice(0, i).filter((item) => item.name === file.name).length
          }
          title={file.name}
          icon="x"
          onPress={() => onChange(files.filter((_, index) => index !== i))}
        />
      ))}
      <Button
        title={t.attach}
        icon="paperclip"
        disabled={busy || disabled}
        onPress={() => void pick()}
      />
      {!!error && <Text style={shared.error}>{error}</Text>}
    </>
  );
}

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
