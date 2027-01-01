/* global __dirname, module, require */
const { resolve } = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// Expo watches workspace packages, but shared domain code lives outside them.
config.watchFolders.push(resolve(__dirname, "../../src/shared"));

module.exports = config;
