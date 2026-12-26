import { Clipboard, mount, platform } from "nsh";
import * as fs from "fs/promises";
import process from "process";
import { LocalDb, MapLauncher, PosterAlbum, SecureStore } from "gomate-native";
import { Share } from "nsh-extra";
import { GoMateNativeApp, createNativePosterExportHost } from "@gomate/app/native";
import type { MapLauncherHost, NativeMapProvider } from "@gomate/app/places";

// Same shared flow as the desktop host; the keychain nshm owns the refresh
// token and the shared app renders the in-app login page.
const secureStore = {
  get: (key: string) => SecureStore.get(key),
  set: (key: string, value: string) => SecureStore.set(key, value),
  delete: (key: string) => SecureStore.delete(key),
};

// Share poster export (#64): Photos on iOS, MediaStore on Android, Share
// sheet and clipboard for the native actions.
const clipboardWriteImage =
  typeof Clipboard.writeImage === "function"
    ? (src: string) => Clipboard.writeImage(src)
    : undefined;
const posterExport = createNativePosterExportHost({
  platformOs: platform.os,
  dataDir: process.dataDir,
  mkdir: fs.mkdir,
  writeFile: fs.writeFile,
  share: (content) => Share.show(content),
  clipboardWriteImage,
  saveToAlbum: (dataUrl, fileName) => PosterAlbum.saveImageToAlbum(dataUrl, fileName),
});

const mapLauncher: MapLauncherHost | null =
  platform.os === "ios" || platform.os === "android"
    ? {
        os: platform.os,
        availableProviders: async () =>
          (await MapLauncher.availableMaps()) as readonly NativeMapProvider[],
        open: (provider, url) => MapLauncher.open(provider, url),
      }
    : null;

mount(() => (
  <GoMateNativeApp
    secureStore={secureStore}
    localDb={LocalDb}
    dataDir={process.dataDir}
    posterExport={posterExport}
    mapLauncher={mapLauncher}
  />
));
