/** EC-13: MapLibre needs WebGL; maplibregl.supported() is gone from v3 on, so ask the browser directly. */
export function webglSupported(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
  } catch {
    return false;
  }
}

export const NO_WEBGL = "Peramban Anda tidak mendukung WebGL.";
