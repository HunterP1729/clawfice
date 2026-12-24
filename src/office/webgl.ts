/** WebGL capability check for the 3D office. */

let cached: boolean | undefined;
let software = false;

/** Renderer names of WebGL running on the processor instead of a graphics chip. */
export const isSoftwareName = (name: string): boolean => /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);

/**
 * Best-effort WebGL capability check. The probe context is released right away
 * (browsers cap live contexts and drop the oldest one, which could be the real scene's),
 * and the answer is cached so the probe runs at most once per page.
 */
export function detectWebGL(): boolean {
  if (cached !== undefined) return cached;
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGLRenderingContext | null;
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    if (gl && info) software = isSoftwareName(String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)));
    if (gl) gl.getExtension('WEBGL_lose_context')?.loseContext();
    cached = !!gl;
  } catch {
    cached = false;
  }
  return cached;
}

/** True when the browser has no hardware acceleration (known after detectWebGL). */
export function softwareRendering(): boolean {
  return detectWebGL() && software;
}

/** Test hook: forget the cached answer. */
export function resetWebGLDetection(): void {
  cached = undefined;
  software = false;
}
