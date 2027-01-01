import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { File } from "expo-file-system";
import { getDocumentAsync } from "expo-document-picker";
import {
  launchImageLibraryAsync,
  UIImagePickerPreferredAssetRepresentationMode,
} from "expo-image-picker";
import Feather from "@expo/vector-icons/Feather";
import {
  attachment,
  maxTicketFiles,
  maxUploadBytes,
  type TicketFile,
  type Upload,
} from "@office-bot/shared";
import type { OfficeClient } from "@office-bot/client";
import { t } from "../strings";
import { Button, Header } from "../ui/Controls";
import { shared, colors } from "../ui/theme";

function size(bytes: number) {
  if (bytes < 1024) {
    return bytes + " B";
  }

  return bytes < 1024 * 1024
    ? Math.ceil(bytes / 1024) + " KB"
    : (bytes / 1024 / 1024).toFixed(1) + " MB";
}

async function pick(photos: boolean, limit: number) {
  if (!photos) {
    const result = await getDocumentAsync({ multiple: true });

    return result.assets ?? [];
  }
  const result = await launchImageLibraryAsync({
    allowsMultipleSelection: true,
    selectionLimit: limit,
    preferredAssetRepresentationMode:
      UIImagePickerPreferredAssetRepresentationMode.Compatible,
  });

  return (
    result.assets?.map((asset) => ({
      uri: asset.uri,
      name: asset.fileName ?? new File(asset.uri).name,
    })) ?? []
  );
}

function useUploads(files: Upload[], setFiles: (files: Upload[]) => void) {
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const total = files.reduce((sum, file) => sum + bytesOf(file), 0);

  async function add(photos: boolean) {
    setError("");
    setProgress(t.loading);
    try {
      const selection = await pick(photos, maxTicketFiles - files.length);
      const next = [...files];
      let bytes = total;
      for (const [index, asset] of selection.entries()) {
        setProgress(`${t.loading} ${index + 1}/${selection.length}`);
        const file = new File(asset.uri);
        bytes += file.size;
        if (next.length >= maxTicketFiles || bytes > maxUploadBytes) {
          setError(t.fileLimit);

          return;
        }
        const item = attachment.parse({
          name: asset.name,
          data: await file.base64(),
        });
        if (
          !next.some(
            (other) => other.name === item.name && other.data === item.data,
          )
        ) {
          next.push(item);
        }
      }
      setFiles(next);
    } catch {
      setError(t.readError);
    } finally {
      setProgress("");
    }
  }

  return {
    busy: !!progress,
    files,
    progress,
    error,
    total,
    add,
    remove: (file: Upload) => setFiles(files.filter((item) => item !== file)),
  };
}

function bytesOf(file: Upload) {
  return Math.floor((file.data.replace(/=+$/, "").length * 3) / 4);
}
interface UploadProps {
  files?: Upload[];
  onChange: (files: Upload[]) => void;
  disabled?: boolean;
}

export function Uploads({
  files = [],
  onChange,
  disabled: busy = false,
}: UploadProps) {
  const draft = useUploads(files, onChange);
  const disabled = busy || draft.busy || draft.files.length >= maxTicketFiles;

  return (
    <View style={styles.group}>
      <View style={shared.wrap}>
        <Button
          icon="paperclip"
          title={t.attach}
          disabled={disabled}
          onPress={() => void draft.add(false)}
        />
        <Button
          icon="image"
          title={t.photos}
          disabled={disabled}
          onPress={() => void draft.add(true)}
        />
      </View>
      {!!draft.files.length && (
        <Text style={shared.caption}>
          {draft.files.length}/{maxTicketFiles} · {size(draft.total)} /{" "}
          {size(maxUploadBytes)}
        </Text>
      )}
      {draft.files.map((file) => (
        <View
          style={shared.row}
          key={file.name + ":" + file.data.length + ":" + file.data.slice(-32)}
        >
          <Text style={[shared.text, shared.flex]}>
            {file.name} · {size(bytesOf(file))}
          </Text>
          <Button
            icon="x"
            compact
            title={t.remove + " " + file.name}
            disabled={busy || draft.busy}
            onPress={() => draft.remove(file)}
          />
        </View>
      ))}
      {!!draft.progress && <Text style={shared.caption}>{draft.progress}</Text>}
      {!!draft.error && <Text style={shared.error}>{draft.error}</Text>}
    </View>
  );
}

interface FilesProps {
  client: OfficeClient;
  ticket: number;
  files: TicketFile[];
}

type Preview = Awaited<ReturnType<OfficeClient["ticketFile"]>>;

function FileRow({
  client,
  ticket,
  file,
}: Omit<FilesProps, "files"> & { file: TicketFile }) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [failed, setFailed] = useState(false);
  const thumbnail =
    file.type.startsWith("image/") &&
    file.bytes !== null &&
    file.bytes <= maxUploadBytes;
  const load =
    (thumbnail || open) && !preview && !failed && file.bytes !== null;
  const { id, question } = file;
  useEffect(() => {
    if (!load) {
      return;
    }
    let active = true;
    void client.ticketFile(ticket, { id, question }).then(
      (result) => {
        if (active) {
          setPreview(result);
        }
      },
      () => {
        if (active) {
          setFailed(true);
        }
      },
    );

    return () => {
      active = false;
    };
  }, [client, ticket, id, question, load]);

  function retry() {
    setPreview(undefined);
    setFailed(false);
  }

  const missing = failed || file.bytes === null;
  const image =
    preview?.kind === "image" && !failed ? preview.content : undefined;

  return (
    <>
      <Pressable
        accessibilityRole="button"
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.file, pressed && shared.pressed]}
      >
        {image ? (
          <Image
            source={{ uri: image }}
            style={styles.thumb}
            onError={() => setFailed(true)}
          />
        ) : (
          <Feather name="file" size={22} color={colors.muted} />
        )}
        <View style={shared.flex}>
          <Text style={shared.name}>{file.name}</Text>
          <Text style={shared.caption}>
            {file.type} · {file.bytes === null ? t.missing : size(file.bytes)}
          </Text>
        </View>
        <Feather name="maximize-2" size={16} color={colors.peach} />
      </Pressable>
      {open && (
        <Modal onRequestClose={() => setOpen(false)}>
          <SafeAreaView style={shared.screen}>
            <Header title={file.name} back={() => setOpen(false)} />
            {image ? (
              <Image
                source={{ uri: image }}
                resizeMode="contain"
                style={shared.flex}
                onError={() => setFailed(true)}
              />
            ) : (
              <ScrollView contentContainerStyle={shared.body}>
                {missing && (
                  <>
                    <Text style={shared.error}>{t.missing}</Text>
                    {file.bytes !== null && (
                      <Button title={t.retry} onPress={retry} />
                    )}
                  </>
                )}
                {!missing && !preview && (
                  <ActivityIndicator color={colors.mint} />
                )}
                {!missing && preview && (
                  <Text selectable style={shared.text}>
                    {"content" in preview ? preview.content : t[preview.kind]}
                  </Text>
                )}
              </ScrollView>
            )}
          </SafeAreaView>
        </Modal>
      )}
    </>
  );
}

export function TicketFiles({ client, ticket, files }: FilesProps) {
  return files.map((file) => (
    <FileRow key={file.id} client={client} ticket={ticket} file={file} />
  ));
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  file: { ...shared.row, paddingVertical: 8, minHeight: 52 },
  thumb: { width: 50, height: 50, borderRadius: 8 },
});
