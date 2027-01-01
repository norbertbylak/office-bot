import { Image, StyleSheet, Text, View } from "react-native";
import { avatarModels } from "../../../src/shared/office/avatars";
import bunny from "../../../src/renderer/public/models/pets/portraits/bunny.png";
import cat from "../../../src/renderer/public/models/pets/portraits/cat.png";
import dog from "../../../src/renderer/public/models/pets/portraits/dog.png";
import pig from "../../../src/renderer/public/models/pets/portraits/pig.png";
import tiger from "../../../src/renderer/public/models/pets/portraits/tiger.png";
import { avatarSize, colors, shared } from "./theme";

const portraits = { bunny, cat, dog, pig, tiger };
const tints = [colors.peach, colors.lilac, colors.mint, colors.coral];

interface AvatarProps {
  name: string;
  index?: number;
  size?: number;
}

export function Avatar({
  name,
  index = 0,
  size = avatarSize.profile,
}: AvatarProps) {
  const model = avatarModels[index % avatarModels.length];
  const color = tints[index % tints.length] ?? colors.peach;
  const frame = {
    width: size,
    height: size,
    borderRadius: size * 0.32,
    borderColor: color + "26",
    backgroundColor: color + "20",
  };
  const portrait = { height: size * 0.88, width: size * 0.88 };

  return (
    <View style={[styles.avatar, frame]}>
      {model ? (
        <Image
          accessible={false}
          source={portraits[model]}
          style={portrait}
          resizeMode="contain"
        />
      ) : (
        <Text style={[styles.initial, { color }]}>
          {Array.from(name)[0]?.toUpperCase()}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { ...shared.center, borderWidth: 1 },
  initial: { fontSize: 21, fontWeight: "700" },
});
