# Workshop models

- `pets/` contains the animated characters and the `Textures/` directory referenced by their GLB files. Each model has a matching PNG in `pets/portraits/`. Add the same name to the end of `src/shared/office/avatars.ts` and provide its `station` translation. The array order preserves saved avatar choices.
- `room/` contains the building and furniture models referenced by `workshopTheme.ts`.

The animal GLBs and their palette come from Kenney's Cube Pets 1.0. Their original animation clips are retained. The workshop samples the original walk clip for short trips into the aisle. Three local morph targets on the body mesh close the existing eyes and shift the gaze left and right. Their neutral weights preserve the source expression. Furniture is from Kenney's Furniture Pack 1.0. Selected OBJ and MTL files were converted to GLB with Three.js, retaining geometry and diffuse colors and centering the origin at floor level. Both packs are CC0. Their original license notices accompany the files.

- [Cube Pets](https://kenney.nl/assets/cube-pets) · [Cube Pets on OpenGameArt](https://opengameart.org/content/cube-pets)
- [Furniture Kit](https://opengameart.org/content/furniture-kit)

The red timber gable and rear wall are cutaway sections of the CC0 Open Barn by Quaternius. They retain the source triangles, normals and materials. The foreground and roof are open to the office camera. [Original pack](https://quaternius.com/packs/farmbuildings.html) · [Open Barn](https://poly.pizza/m/ZIdWHxYsUv)

The five PNG portraits in `pets/portraits/` depict the matching Cube Pets characters. They are project-supplied artwork. The original rendering steps are undocumented. The models and palette remain CC0.
