import { useLoader } from "@react-three/fiber";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export function useOfficeModel(folder: "pets" | "room", model: string) {
  const url = new URL(`./models/${folder}/${model}.glb`, document.baseURI);
  return useLoader(GLTFLoader, url.href);
}
