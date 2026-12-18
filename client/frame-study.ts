/** Intervals are in ms. A 1% low averages the slowest frames before converting to FPS. */
export function frameReport(intervals: readonly number[]) {
  if (!intervals.length) return null
  const sorted = [...intervals].sort((a, b) => b - a)
  const average = (ms: number[]) => (1000 * ms.length) / ms.reduce((a, b) => a + b, 0)
  return {
    frames: sorted.length,
    fps: average(sorted),
    low: average(sorted.slice(0, Math.ceil(sorted.length / 100))),
    worst: sorted[0],
    spikes: sorted.filter((ms) => ms > 1000 / 30).length
  }
}

/** Non-blocking GPU samples. Query results can arrive several frames late.
 * All outstanding samples become unreliable if the clock goes disjoint. */
export function gpuTimer(gl: WebGL2RenderingContext) {
  const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2")
  const pending: WebGLQuery[] = []
  let sum = 0,
    count = 0,
    active = false
  function clear() {
    for (const query of pending) gl.deleteQuery(query)
    pending.length = 0
  }
  function read() {
    if (!ext || !pending.length) return
    if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
      clear()
      return
    }
    while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = pending.shift()!
      const ns = gl.getQueryParameter(q, gl.QUERY_RESULT)
      if (Number.isFinite(ns) && ns > 0) {
        sum += ns / 1e6
        count++
      }
      gl.deleteQuery(q)
    }
  }
  function end() {
    if (active) {
      gl.endQuery(ext.TIME_ELAPSED_EXT)
      active = false
    }
  }
  return {
    begin() {
      if (!ext) return
      read()
      if (pending.length >= 8 || gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) return
      const query = gl.createQuery()
      if (!query) return
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query)
      active = true
      pending.push(query)
    },
    end,
    finish() {
      end()
      read()
      clear()
      return count ? sum / count : null
    }
  }
}
