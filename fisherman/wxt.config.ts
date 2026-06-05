import { defineConfig } from 'wxt';

// See https://wxt.dev/api/config.html
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  outDir: "dist",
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
