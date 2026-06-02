export default defineBackground(() => {
  browser.runtime.onInstalled.addListener((details) => {
    console.info('Fisherman addon installed', {
      id: browser.runtime.id,
      reason: details.reason,
    });
  });
});
