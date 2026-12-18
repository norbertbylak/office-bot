# Office layout

The office, team list and chat share the same agent profiles, saved in SQLite.

- `src/shared/office/team.ts` owns agent identity and logical seating. The internal `teamId` groups seats for layout only. Each bay seats four agents. A full group expands to another bay. Editing an agent preserves the seat.
- `src/renderer/features/office/layout/workshop.ts` projects occupied bays onto an expanding grid. It places tabletops, monitors and occupants and opens interior walls where bays meet. The shop owns furnishings. Only placed items in `layout/furnishings.ts` provide rest stops. A preview is purely visual. A camera move or panel resize has no effect on assignments.
- `src/renderer/features/office/layout/workshopTheme.ts` selects bundled GLB models for visual roles. Supply another theme to the same layout for different pets and furniture. A layout with a different footprint or seating pose can supply a different projection in Room. Keep models, metres, and camera coordinates out of manager commands.
- `office/motion/` calculates pet poses, walks and reactions to neighbours and the viewer. To change how a pet behaves, start here. The simulation takes elapsed time and layout data as inputs. Its tests run without a canvas.
- `office/scene/OfficeScene.tsx` sets up the canvas, camera and lighting. Under `scene/`, `room/` assembles the room, renders static models and advances the simulation. `pets/` applies the resulting poses to the animated models. `interaction/` identifies the visible pet under a screen coordinate.
- `office/viewport/` handles pan, zoom, pointer capture and hover cards. It communicates with the scene through the types in `office/petInteraction.ts`. All `office/` paths above are relative to `src/renderer/features/`.
- `src/renderer/public/models/SOURCES.md` records sources and visual adaptations. All models and the animal palette ship with the application.

To check the interaction, add an agent in Team and hover over the new pet. The tooltip shows the current name and the optional job title. Click the pet to open its chat, rename the agent in settings and hover again. The new name should appear at the same seat.
