import * as THREE from "three"
import type { Avatar } from "../contracts.ts"
import type { PhysicsWorld } from "../../shared/physics.ts"

const up = new THREE.Vector3(0, 1, 0)
const normal = new THREE.Vector3()
const plane = new THREE.PlaneGeometry(1.95, 1.95).rotateX(-Math.PI / 2)

/** One draw per avatar. The broad shadow stays under the hips while the two
 * small shadows move with the boots. All three fade as the player jumps. */
export function footShadows() {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      left: { value: new THREE.Vector3() },
      right: { value: new THREE.Vector3() },
      weight: { value: 0 }
    },
    vertexShader: `
      varying vec2 floorXY;
      void main(){
        floorXY=position.xz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 floorXY;
      uniform vec3 left, right;
      uniform float weight;
      float foot(vec3 sole){
        vec2 d=(floorXY-sole.xz)*vec2(6.6,4.35);
        return .43*exp(-dot(d,d))*(1.-smoothstep(.01,.38,sole.y));
      }
      void main(){
        float shade=weight*exp(-dot(floorXY,floorXY)*6.8)+foot(left)+foot(right);
        gl_FragColor=vec4(.019,.014,.017,min(.69,shade));
      }`,
    transparent: true,
    depthWrite: false,
    toneMapped: false
  })
  const mesh = new THREE.Mesh(plane, mat)
  mesh.renderOrder = 1
  return mesh
}

export function placeShadows(
  mesh: ReturnType<typeof footShadows>,
  avatar: Pick<Avatar, "object" | "soles">,
  ray: PhysicsWorld["raycast"],
  detailed: boolean
) {
  const { x, y, z } = avatar.object.position
  const ground = ray({ x, y: y + 0.3, z }, { x: 0, y: -1, z: 0 }, 3)
  mesh.visible = !!ground && ground.normal.y > 0.45
  if (!ground || !mesh.visible) return
  const { left, right, weight } = mesh.material.uniforms
  const height = Math.max(0, ground.dist - 0.3)
  mesh.position.set(x, y + 0.3 - ground.dist + 0.034, z)
  mesh.quaternion.setFromUnitVectors(up, normal.copy(ground.normal).normalize())
  mesh.rotateY(avatar.object.rotation.y)
  weight.value = (detailed ? 0.19 : 0.33) * Math.exp(-height * 1.65)
  avatar.soles(left.value, right.value)
  mesh.worldToLocal(left.value)
  mesh.worldToLocal(right.value)
}
