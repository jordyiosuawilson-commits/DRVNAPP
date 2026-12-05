// DRIVEN's own switches: where this app does something other than openGym. Each one names both
// answers, so the code beside it stays openGym's and DRIVEN's choice is in one place.
//
// The test suite runs with openGym's answers (test-setup.js sets globalThis.__DRIVEN_UPSTREAM__,
// which also holds after a vi.resetModules), so the upstream tests keep covering the code they
// were written for. DRIVEN's own tests flip a switch with FEATURES.x = … and put it back after;
// brand.test.js checks DRIVEN's choices.
const SWITCHES = {
  // Body measurements (tape-measure check-ins). Body weight and progress photos stay.
  measurements: { driven: false, upstream: true },
  // The daily check-in for the coach: asked before every workout unless switched off (openGym asks
  // first whether you want it), a Home card for rest days, and "something hurts" with a note.
  coachCheckin: { driven: true, upstream: false },
}

/** DRIVEN's answer for every switch. */
export const DRIVEN_CHOICES = Object.fromEntries(Object.entries(SWITCHES).map(([k, v]) => [k, v.driven]))

const UPSTREAM = globalThis.__DRIVEN_UPSTREAM__ === true
export const FEATURES = Object.fromEntries(Object.entries(SWITCHES).map(([k, v]) => [k, UPSTREAM ? v.upstream : v.driven]))

// An id that is not a switch is on: page-layout.js asks about every Stats link this way.
export const featureOn = id => FEATURES[id] !== false
