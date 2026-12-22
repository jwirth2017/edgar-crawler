// Looks being compared, chosen in the address bar. Nothing here is part of the plan:
//   ?stone=cool            the cooler gray-cream stone
//   ?gable=rect | arch     mock-ups for the right front gable window
const q = new URLSearchParams(globalThis.location?.search || '');
export const stoneLook = q.get('stone');
const GABLE = {
  rect: { w: 5, z0: 21.5, z1: 24.5, lintel: true },         // 5'0" x 3'0"
  arch: { w: 5, z0: 21.5, z1: 26.17, arch: true, fine: true },          // 5'0" x 4'8"
};
/** The gable window to draw: the plan's own, unless a mock-up was asked for. */
export const gableWindow = (r) => (r.id === 'gRight' && GABLE[q.get('gable')]) || r.window;
