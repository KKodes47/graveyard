// Node 25+ ships its own global `localStorage` (Web Storage API), which hides the one
// jsdom provides. Point tests back at jsdom's so they behave the same on every Node version.
if (globalThis.jsdom?.window?.localStorage) {
  Object.defineProperty(globalThis, 'localStorage', {
    value: globalThis.jsdom.window.localStorage,
    configurable: true,
    writable: true,
  })
}
