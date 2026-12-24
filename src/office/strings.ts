/** Strings owned by the 3D office module (fallback screens). */
const STRINGS = {
 noWebglTitle: '3D view unavailable',
  noWebglBody: 'Your browser or device does not support WebGL, so the 3D office cannot be displayed. Try a recent version of Chrome, Edge, Firefox or Safari with hardware acceleration enabled.',
  crashTitle: 'The 3D office hit a problem',
  crashBody: 'Something went wrong while rendering the scene. Your agents are still being tracked.',
  contextLostBody: 'The graphics context was lost (the GPU may have been reset).',
  retry: 'Reload 3D view',
  canvasLabel: '3D office with your agents',
  softwareTitle: 'Graphics acceleration is off in your browser',
  softwareBody: 'The office is being drawn by your processor, so it is slow and shown in low detail. In Chrome or Edge, open Settings → System, turn on “Use graphics acceleration when available” and relaunch the browser.',
  dismiss: 'Dismiss',
};

export type OfficeStringKey = keyof typeof STRINGS;

export function officeString(key: OfficeStringKey): string {
  return STRINGS[key];
}
