import { expect, test } from "bun:test"
import { frameReport, gpuTimer } from "../client/frame-study.ts"

test("report uses elapsed time, the slowest percentile and exact spike threshold", () => {
  expect(frameReport([])).toBeNull()
  const r = frameReport([...Array(198).fill(10), 40, 60])!
  expect(r.low).toBe(20)
  expect(r.frames).toBe(200)
  expect(r.fps).toBeCloseTo(200000 / 2080)
  expect(r.spikes).toBe(2)
  expect(r.worst).toBe(60)
  expect(frameReport([1000 / 30])?.spikes).toBe(0)
})
test("GPU timings never block or substitute CPU time for an unsupported GPU counter", () => {
  const none = gpuTimer({ getExtension: () => null } as unknown as WebGL2RenderingContext)
  none.begin()
  none.end()
  expect(none.finish()).toBeNull()
  let available = false,
    disjoint = false,
    deleted = 0,
    reads = 0,
    ends = 0
  const gl = {
    getExtension: () => ({ TIME_ELAPSED_EXT: 1, GPU_DISJOINT_EXT: 2 }),
    createQuery: () => ({}),
    getQuery: () => null,
    beginQuery: () => {},
    endQuery: () => ends++,
    getParameter: () => disjoint,
    QUERY_RESULT_AVAILABLE: 3,
    getQueryParameter: (_: unknown, key: number) => {
      if (key === 3) return available
      reads++
      return 4200000
    },
    deleteQuery: () => deleted++
  } as unknown as WebGL2RenderingContext
  const timer = gpuTimer(gl)
  for (let i = 0; i < 20; i++) {
    timer.begin()
    timer.end()
  }
  expect(ends).toBe(8)
  expect(reads).toBe(0)
  disjoint = true
  timer.begin()
  expect(deleted).toBe(8)
  disjoint = false
  available = true
  expect(timer.finish()).toBe(4.2)
  expect(deleted).toBe(9)
  expect(ends).toBe(9)
})

test("the same route and blast schedule run at different refresh rates and clean up", async () => {
  const { combat } = await import("../client/combat.ts")
  const THREE = await import("three")
  function exercise(hz: number) {
    const scene = new THREE.Scene()
    let released = 0,
      shots = 0,
      visible = false
    const explosions: string[] = []
    const idle = () => {}
    const stage = {
      scene,
      camera: new THREE.PerspectiveCamera(),
      physics: {},
      world: { resetDamage: idle, update: idle },
      renderer: {
        shadowMap: { enabled: false },
        getContext: () => ({ getExtension: () => null }),
        info: { reset: idle, render: { calls: 34, triangles: 501 } },
        domElement: { width: 800, height: 600 }
      },
      look: { render: idle },
      createAvatar: () => ({
        object: new THREE.Group(),
        update: idle,
        flash: idle,
        setLabelVisible: idle,
        muzzleWorld: () => null,
        dispose: () => released++
      }),
      viewmodel: {
        resetWeapon: idle,
        setVisible: (v: boolean) => {
          visible = v
        },
        update: idle,
        illuminate: idle,
        muzzleWorld: idle,
        fire: () => shots++
      },
      fx: {
        clear: () => {
          explosions.length = 0
          shots = 0
        },
        tracer: idle,
        muzzle: idle,
        update: idle,
        hitPuff: idle,
        explosion: (_: unknown, id: string) => explosions.push(id)
      }
    } as unknown as import("../client/game.ts").Stage
    const run = combat(stage)
    expect(visible).toBe(true)
    run.tick(0)
    for (let frame = 0; frame < 12 * hz; frame++) run.tick(1500 + (frame * 1000) / hz)
    const result = run.tick(13500)
    if (typeof result === "number") throw Error("missing results")
    expect(result.fps).toBeCloseTo(hz)
    expect(result.low).toBeCloseTo(hz)
    expect(result.calls).toBe(34)
    expect(result.triangles).toBe(501)
    expect(result.gpu).toBeNull()
    expect(explosions.length).toBe(7)
    expect(shots).toBeGreaterThan(50)
    const events = [...explosions]
    run.dispose()
    expect(scene.children.length).toBe(0)
    expect(released).toBe(6)
    expect(visible).toBe(false)
    return events
  }
  expect(exercise(30)).toEqual(exercise(120))
})
