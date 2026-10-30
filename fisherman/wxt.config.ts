import { defineConfig } from 'wxt';

// See https://wxt.dev/api/config.html
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  outDir: "dist",
  manifest: {
    host_permissions: [
      'https://www.twitch.tv/homkasfishingbot',
      'http://localhost/*',
      'http://127.0.0.1/*',
      // TODO: we might need get this configurable
      'http://192.168.0.94/*',
    ],
    permissions: ['tabs', 'scripting', 'storage'],
  },
  dev: {
    server: {
      port: 3100,
    },
  },
  webExt: {
    disabled: true,
    // chromiumArgs: ["--disable-features=DisableLoadExtensionCommandLineSwitch"],
    // binaries: {
    //   chrome: '/Applications/Google Chrome Dev.app/Contents/MacOS/Google Chrome Dev',
    // },
  },
});
