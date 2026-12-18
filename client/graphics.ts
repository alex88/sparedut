import type { LookId } from "./look-choice.ts"
import type { Quality } from "./contracts.ts"

export const controls = {
  shadows: ["bassa", "media", "alta"],
  reflections: ["off", "on"],
  occlusion: ["off", "on"],
  textures: ["1024", "2048", "4096"],
  vegetation: ["bassa", "media", "alta"],
  antialias: ["off", "on"]
} as const
export type Graphics = { [K in keyof typeof controls]?: typeof controls[K][number] }
export const graphicsKeys = Object.keys(controls) as (keyof Graphics)[]

export function validGraphics(data: unknown): Graphics {
  if (!data || typeof data !== "object") return {}
  return Object.fromEntries(Object.entries(data).filter(([k, v]) =>
    graphicsKeys.includes(k as keyof Graphics) && (controls[k as keyof Graphics] as readonly string[]).includes(v)))
}

export function graphics(q: Quality, g: Graphics = {}) {
  const enabled = (v: "on" | "off" | undefined, preset: boolean) => v ? v === "on" : preset
  return {
    shadows: g.shadows ?? q,
    reflections: enabled(g.reflections, q === "alta"),
    occlusion: enabled(g.occlusion, q === "alta"),
    textures: Number(g.textures ?? (q === "bassa" ? 1024 : 4096)),
    vegetation: g.vegetation ?? q,
    antialias: enabled(g.antialias, q !== "bassa")
  }
}
export type GraphicsOptions = ReturnType<typeof graphics>

/** Only these options are fixed for the lifetime of the renderer. Compare
 * resolved values so a preset, an override and an automatic recommendation
 * behave alike. Before WebGL starts, the latest choices can still apply. */
export function pendingGraphics(active: GraphicsOptions | undefined, requested: GraphicsOptions, look: LookId) {
  const pending: ("textures" | "antialias")[] = []
  if (active) {
    if (look === "ver" && active.textures !== requested.textures) pending.push("textures")
    if (active.antialias !== requested.antialias) pending.push("antialias")
  }
  return pending
}

/** Median of warm GPU samples, normalized to the actual display load.
 * A 4K monitor needs more headroom than a phone at the same sample rate. */
export function recommend(samples: number[], pixels: number): Quality {
  const cost = [...samples].sort((a, b) => a - b)[Math.floor(samples.length / 2)]
  const adjusted = cost * Math.max(.75, Math.min(3, pixels / 1440000))
  return adjusted < 7 ? "alta" : adjusted < 21 ? "media" : "bassa"
}

/** A short test with a dedicated context. It never changes game camera
 * state, requires no downloads, and can run before a map is ready. */
export async function benchmark() {
  const canvas = document.createElement("canvas")
  canvas.width = 960
  canvas.height = 540
  const gl = canvas.getContext("webgl2", { antialias: false, powerPreference: "high-performance" })
  if (!gl) throw Error("WebGL2 unavailable")
  try {
    const program = gl.createProgram()!
    for (const [type, source] of [
      [gl.VERTEX_SHADER, "void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(p*2.-1.,0.,1.); }"],
      [gl.FRAGMENT_SHADER, "precision highp float; out vec4 result; void main(){ vec3 c=vec3(gl_FragCoord.xy*.01,0.3); for(int i=0;i<24;i++) c=normalize(sin(c.yzx*1.7+float(i))+c); result=vec4(c*.5+.5,1.); }"]
    ] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, "#version 300 es\n" + source)
      gl.compileShader(shader)
      gl.attachShader(program, shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error("Benchmark shader unavailable")
    gl.useProgram(program)
    const pixel = new Uint8Array(4)
    const samples = []
    for (let i = 0; i < 6; i++) {
      await new Promise(requestAnimationFrame)
      const start = performance.now()
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      // Reading one pixel measures completion rather than command submission.
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
      if (gl.isContextLost() || !pixel[3]) throw Error("Benchmark failed")
      if (i) samples.push(performance.now() - start)
    }
    return recommend(samples, innerWidth * innerHeight * Math.min(devicePixelRatio, 2) ** 2)
  } finally {
    gl.getExtension("WEBGL_lose_context")?.loseContext()
  }
}
