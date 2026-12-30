// Bundled hosts use the portable ws implementation. Optional native addons
// can otherwise resolve to empty modules and crash on the first masked frame.
export const socketDefines = {
  "process.env.WS_NO_BUFFER_UTIL": "true",
  "process.env.WS_NO_UTF_8_VALIDATE": "true",
};
