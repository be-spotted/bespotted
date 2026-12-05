// The browser's own Back and Forward (NavigationController), as the toolbar
// buttons and Android's system Back run them, for backPresses.mjs.
const appTab = async () => (await chrome.tabs.query({})).find((tab) => !tab.url.startsWith("chrome-extension:"));
self.goBack = async () => chrome.tabs.goBack((await appTab()).id);
self.goForward = async () => chrome.tabs.goForward((await appTab()).id);
