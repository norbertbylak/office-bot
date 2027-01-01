/* global module, process */

module.exports = ({ config }) => {
  const enableRemoteNotifications = process.env.OFFICE_IOS_PUSH === "1";
  return {
    ...config,
    ios: {
      ...config.ios,
      bundleIdentifier:
        process.env.OFFICE_IOS_BUNDLE_ID || config.ios.bundleIdentifier,
    },
    plugins: [
      ...config.plugins,
      ["expo-notifications", { enableRemoteNotifications }],
      ["./plugins/withIosBuild", { enableRemoteNotifications }],
    ],
  };
};
