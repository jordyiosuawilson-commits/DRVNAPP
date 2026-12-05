// DRIVEN's own switches: which openGym features this app shows. The code behind a switched-off
// feature stays (data, sync and backups keep working), only its screens and entry points go.
//
// The test suite turns everything back on (test-setup.js sets globalThis.__DRIVEN_ALL_FEATURES__,
// which also holds after a vi.resetModules), so the upstream tests keep covering the code they
// were written for; brand.test.js checks DRIVEN's own choices.
const DEFAULTS = {
  // Body measurements (tape-measure check-ins). Body weight and progress photos stay.
  measurements: false,
}
const ALL = globalThis.__DRIVEN_ALL_FEATURES__ === true
export const FEATURES = Object.fromEntries(Object.entries(DEFAULTS).map(([k, v]) => [k, ALL || v]))

export const featureOn = id => FEATURES[id] !== false
