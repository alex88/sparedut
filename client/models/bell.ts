import * as THREE from "three"

// The gallery limits lateral travel. Tune the effective pendulum length
// so the miniature's swing is readable at game scale.
const LIMIT = 0.39
const LENGTH = 0.105
const DRAG = 4.4

/** Drive the hinge from its actual path. First-person hands use eye space,
 * while another traveller's tower is already in the world. */
export function hangingBell(hinge: THREE.Object3D, eye?: THREE.Camera) {
  const point = new THREE.Vector3()
  const last = new THREE.Vector3()
  const velocity = new THREE.Vector3()
  const previous = new THREE.Vector3()
  const force = new THREE.Vector3()
  const frame = new THREE.Quaternion()
  const inverse = new THREE.Quaternion()
  let lastDt = -1
  let lastRollRate = 0
  let angle = 0
  let speed = 0

  return (dt: number) => {
    if (dt <= 0) {
      hinge.rotation.z = angle
      return
    }
    hinge.getWorldPosition(point)
    hinge.parent!.getWorldQuaternion(frame)
    if (eye) {
      point.applyQuaternion(eye.quaternion).add(eye.position)
      frame.premultiply(eye.quaternion)
    }

    // Sample two displacements before taking a derivative. Equipping the
    // model while moving must not kick the bell across the whole arch.
    force.setScalar(0)
    if (lastDt >= 0) {
      // Only a twist around the pin changes the relative angular speed.
      // Use the short arc even when the camera wraps through a full turn.
      const turn = inverse.multiply(frame)
      const rollRate = 2 * Math.atan2(turn.w < 0 ? -turn.z : turn.z, Math.abs(turn.w)) / dt
      velocity.subVectors(point, last).divideScalar(dt)
      if (lastDt > 0) {
        speed += lastRollRate - rollRate
        force.subVectors(previous, velocity).multiplyScalar(2 / (dt + lastDt))
        force.clampLength(0, 7)
      }
      previous.copy(velocity)
      lastRollRate = rollRate
      lastDt = dt
    } else lastDt = 0
    last.copy(point)
    force.y -= 9.81
    force.applyQuaternion(inverse.copy(frame).invert())

    // Resolve gravity and the beam's acceleration along the arc. Small
    // substeps keep the end stops stable even at low display rates.
    const steps = Math.ceil(dt * 120)
    const h = dt / steps
    for (let i = 0; i < steps; i++) {
      const tangent = force.x * Math.cos(angle) + force.y * Math.sin(angle)
      speed += (tangent / LENGTH - DRAG * speed) * h
      angle += speed * h
      if (Math.abs(angle) > LIMIT) {
        angle = Math.sign(angle) * LIMIT
        speed *= -0.16
      }
    }
    hinge.rotation.z = angle
  }
}
