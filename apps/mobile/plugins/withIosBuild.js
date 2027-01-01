/* global module, require */

const {
  IOSConfig,
  withEntitlementsPlist,
  withXcodeProject,
} = require("expo/config-plugins");

// react-native-xcode.sh writes the Metro host here for physical debug devices.
const metroAddress =
  "$(CONFIGURATION_BUILD_DIR)/$(UNLOCALIZED_RESOURCES_FOLDER_PATH)/ip.txt";

module.exports = function withIosBuild(config, { enableRemoteNotifications }) {
  if (!enableRemoteNotifications) {
    // expo-notifications skips adding this key but leaves previous builds intact.
    config = withEntitlementsPlist(config, (mod) => {
      delete mod.modResults["aps-environment"];
      return mod;
    });
  }

  return withXcodeProject(config, (mod) => {
    const project = mod.modResults;
    const phase = project.pbxItemByComment(
      "Bundle React Native code and images",
      "PBXShellScriptBuildPhase",
    );
    if (!phase)
      throw new Error("Missing React Native bundle phase in the iOS project");
    const outputs = (phase.outputPaths ??= []);
    if (
      !outputs.some(
        (path) => IOSConfig.XcodeUtils.unquote(path) === metroAddress,
      )
    ) {
      outputs.push(JSON.stringify(metroAddress));
    }

    // Expo only requests provisioning updates when it selects the team itself.
    // Let it renew short-lived Personal Team profiles on subsequent device builds.
    if (!enableRemoteNotifications && !config.ios?.appleTeamId) {
      const { target } = project.getTarget(
        "com.apple.product-type.application",
      );
      const builds = IOSConfig.XcodeUtils.getBuildConfigurationsForListId(
        project,
        target.buildConfigurationList,
      );
      for (const [, { buildSettings }] of builds) {
        if (buildSettings.CODE_SIGN_STYLE === "Automatic") {
          delete buildSettings.DEVELOPMENT_TEAM;
        }
      }
    }
    return mod;
  });
};
