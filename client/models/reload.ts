import * as THREE from "three"
import { WEAPONS, type WeaponId } from "../../shared/weapons.ts"
import type { ViewmodelFrame } from "../contracts.ts"
import { henDrop, HEN_IN, HEN_RELOAD, PUMP, RIFLE_FEED } from "../firstperson.ts"
import { cartridge, charger } from "./ammunition.ts"
import type { Arm } from "./hands.ts"
import type { RigOffset } from "./handling.ts"
import { bump, clamp, ramp } from "./kit.ts"
import type { WeaponModel } from "./weapons.ts"

const across = new THREE.Vector3(1, 0, 0)
const from = new THREE.Vector3(-.325, -.185, -.048)
const over = new THREE.Vector3(0, .246, -.12)
const tuck = new THREE.Vector3(-.054, -.005, .01)

/** A hand stays in the part's local frame while it carries it, even
 * with a canted magazine, hinged barrels or an unlocked bolt handle. */
function onPart(out: THREE.Vector3, part: THREE.Object3D, x: number, y: number, z: number) {
  return out.set(x, y, z).applyQuaternion(part.quaternion).add(part.position)
}

function interval(p: number, a: number, b: number, c: number, d: number) {
  return ramp(p, a, b) - ramp(p, c, d)
}

export function loading(rig: THREE.Group, left: Arm, right: Arm, A: RigOffset) {
  const grip = new THREE.Vector3()
  const tray = charger(rig)
  const round = cartridge(false, true)
  round.name = "inspection-round"
  round.visible = false
  rig.add(round)
  const hens: THREE.Object3D[] = []
  let occupied = false
  const support = left.root.position
  const trigger = right.root.position

  // The detailed rifle's wooden terminal is offset from the old placeholder.
  function workBolt(bolt: THREE.Object3D, turn: number, pull: number, weight: number) {
    bolt.rotation.z += 1.18 * turn
    bolt.position.z += .071 * pull
    if (bolt.getObjectByName("bolt")) onPart(grip, bolt, .051, -.049, .053)
    else onPart(grip, bolt, .052, -.013, .02)
    trigger.lerp(grip, weight)
    trigger.x += .048 * Math.sin(weight * Math.PI) + .012 * weight
    right.pose(-.22, .09, .18 + .89 * turn, weight, .78, .87, .92)
  }

  return {
    clearHens() {
      for (const hen of hens) hen.removeFromParent()
      hens.length = 0
    },
    reset(f: ViewmodelFrame) {
      round.visible = tray.visible = false
      for (const hen of hens) hen.visible = false
      if (f.reload === null) occupied = f.henAtMouth
    },
    cycle(bolt: THREE.Object3D, p: number) {
      workBolt(bolt, interval(p, .13, .29, .72, .86), interval(p, .28, .46, .54, .74), interval(p, 0, .14, .86, 1))
      A.rz += .115 * bump(p, 0, 1)
      A.px -= .064 * bump(p, 0, 1)
      A.ry -= .102 * bump(p, 0, 1)
      A.py -= .023 * bump(p, 0, 1)
    },
    /** Check the magazine, then crack the action just far enough to see
     * the chamber. No ammunition leaves the weapon during inspection. */
    inspect(id: WeaponId, model: WeaponModel, p: number, rounds: number) {
      const lift = interval(p, 0, .18, .83, 1)
      const out = interval(p, .19, .34, .48, .6)
      const check = interval(p, .68, .74, .811, .85)
      const { mag, slide, bolt, barrels, shells, lid } = model.parts
      const mill = id === "mulin"
      const pistol = id === "mandi"
      A.px -= (mill ? .214 : .092) * lift
      A.py += (mill ? .11 : .082) * lift
      A.pz -= .046 * lift
      A.rx += .12 * lift - .08 * check
      A.ry += (mill ? -.65 : .69) * lift
      A.rz += (mill ? .38 : -.55) * lift + .49 * check
      right.index = .23
      if (mag) {
        const take = interval(p, .06, .18, .6, .68)
        mag.position.y -= (mill ? .052 : pistol ? .089 : .119) * out
        mag.position.x += (mill ? .096 : -.088) * out
        if (pistol) mag.position.z -= .058 * out
        mag.rotation.z += (mill ? -.4 : .41) * out
        if (mill) {
          trigger.lerp(onPart(grip, mag, .093, .021, -.02), take)
          right.pose(-.48, .24, mag.rotation.z, take, .74)
        } else {
          onPart(grip, mag, pistol ? 0 : -.027, pistol ? .011 : -.068, .025)
          if (pistol) grip.applyQuaternion(mag.parent!.quaternion)
          if (pistol) support.set(-.31, -.32, .112)
          support.lerp(grip, take)
          left.pose(-.45, -.46, mag.rotation.z, take, .84)
          if (rounds && out > .65) {
            round.visible = true
            const lip = pistol ? (mag.getObjectByName("mag") ? .065 : .09) : .033
            onPart(round.position, mag, 0, lip, .016)
            round.quaternion.copy(mag.quaternion)
            if (pistol) {
              round.position.applyQuaternion(mag.parent!.quaternion)
              round.quaternion.premultiply(mag.parent!.quaternion)
            }
          }
        }
      }
      if (barrels && shells) {
        const open = interval(p, .21, .35, .7, .82)
        barrels.rotation.x -= .57 * open
        support.sub(barrels.position).applyAxisAngle(across, barrels.rotation.x).add(barrels.position)
        left.pose(-1.24 + barrels.rotation.x, 0, .14, open, .93)
        shells.forEach((sh, i) => { sh.visible = open > .02 && i >= 2 - rounds })
      } else if (id === "cjampanili") {
        workBolt(bolt!, interval(p, .27, .38, .73, .81), .54 * interval(p, .36, .44, .65, .74), interval(p, .11, .26, .81, .94))
      } else if (slide || bolt) {
        const handle = (slide ?? bolt)!
        const touch = interval(p, .6, .68, .84, .954)
        if (!slide || rounds) handle.position.z += .021 * check
        support.lerp(onPart(grip, handle, -.01, .012, slide ? .073 : 0), touch)
        support.x -= .096 * Math.sin(touch * Math.PI)
        left.pose(1.16, -.16, -.25, touch, .81)
      } else if (lid) {
        lid.rotation.x += 1.48 * interval(p, .25, .39, .64, .78)
        const touch = interval(p, .09, .25, .78, .92)
        support.lerp(onPart(grip, lid, -.026, .016, -.058), touch)
      }
      return !pistol || (p > .06 && p < .954)
    },
    /** All positions depend on the match's reload clock. Pausing, skipping
     * frames or receiving a higher detail mesh never advances this clock. */
    pose(id: WeaponId, model: WeaponModel, p: number, f: ViewmodelFrame) {
      const parts = model.parts
      const lift = interval(p, 0, .18, .81, 1)
      const count = f.reloadRounds ?? WEAPONS[id].magazine
      right.index = .26
      switch (id) {
        case "mandi": {
          const mag = parts.mag!, slide = parts.slide!
          const out = interval(p, .09, .33, .38, .64)
          const clear = interval(p, .18, .34, .38, .52)
          const seat = bump(p, .62, .7)
          A.rx += .21 * lift + seat * .044
          A.ry += .62 * lift
          A.rz -= .56 * lift
          A.px -= .095 * lift
          A.py += .084 * lift + .009 * seat
          A.pz -= .035 * lift
          mag.position.y -= .127 * out + .23 * clear
          mag.position.x -= .127 * clear
          mag.rotation.z -= .34 * clear
          mag.visible = p < .33 || p > .38
          // The magazine slides along the grip's rake.
          onPart(grip, mag, 0, -.017, .004).applyQuaternion(mag.parent!.quaternion)
          const bring = ramp(p, .33, .4)
          support.set(-.31, -.32, .112).lerp(grip, bring)
          const empty = !f.mag
          const rack = empty ? interval(p, .67, .763, .854, .978) : 0
          // Keep the chambered round and catch the partial magazine. An
          // empty magazine drops free and the slide stays locked until seated.
          if (!empty) support.lerp(grip, interval(p, .015, .09, .25, .33))
          if (empty) slide.position.z += .034 * (1 - ramp(p, .826, .858))
          support.lerp(onPart(grip, slide, -.006, .012, .073), rack)
          support.x -= .126 * Math.sin(rack * Math.PI)
          support.lerp(grip.set(-.31, -.33, .09), empty ? ramp(p, .873, .978) : ramp(p, .7, .91))
          left.pose(-.25, 0, mag.rotation.z, 1, .9 - .57 * seat)
          left.pose(1.34, -.22, -.16, rack, .73, .86, .86)
          return empty ? p > .33 && p < .978 : p > .015 && p < .91
        }
        case "cramar": {
          // Withdraw low to the left, carry the drum back by the lower
          // rim, seat it with a short upward tap, then work the top handle.
          const out = interval(p, .19, .39, .445, .657)
          const away = interval(p, .26, .398, .44, .585)
          const seat = bump(p, .64, .708)
          A.px -= lift * .092
          A.py += lift * .082 + seat * .014
          A.pz -= lift * .033
          A.rx += lift * .11 + seat * .036
          A.ry += lift * .65
          A.rz -= lift * .71 - seat * .044
          const mag = parts.mag!
          mag.position.x -= .03 * out + .115 * away
          mag.position.y -= .136 * out + .28 * away
          mag.position.z += .095 * away
          mag.rotation.y -= .38 * away
          mag.rotation.z += .23 * out
          const take = interval(p, .045, .18, .683, .754)
          support.lerp(onPart(grip, mag, -.027, -.068, .04), take)
          support.x -= .065 * Math.sin(take * Math.PI)
          left.pose(-.54, -.67, .24 + mag.rotation.z, take, .7, .61, .83)
          const bolt = parts.bolt!
          const tug = f.mag ? 0 : interval(p, .78, .842, .846, .874)
          bolt.position.z += .054 * tug
          const rack = f.mag ? 0 : interval(p, .695, .773, .854, .965)
          const sweep = Math.sin(rack * Math.PI)
          support.lerp(onPart(grip, bolt, -.012, .012, 0), rack)
          support.x -= .084 * sweep
          support.y += .041 * sweep
          left.pose(1.03, .18, -.35, rack, .76, .95, .89)
          A.pz += .017 * tug
          return true
        }
        case "doplete": {
          const open = interval(p, .07, .22, .8, .91)
          const snap = bump(p, .887, .958)
          A.rx += .195 * lift + .094 * snap
          A.ry += .79 * lift
          A.rz -= .38 * lift
          A.px -= .086 * lift
          A.py += .019 * lift + .012 * snap
          A.pz -= .094 * lift
          const barrel = parts.barrels!
          barrel.rotation.x -= .78 * open
          support.sub(barrel.position).applyAxisAngle(across, barrel.rotation.x).add(barrel.position)
          left.pose(-1.24 + barrel.rotation.x, 0, .14, open, .93)
          const release = interval(p, .225, .361, .718, .837)
          const fetch = interval(p, .266, .381, .409, .521)
          const insert = ramp(p, .536, .699)
          const remaining = f.mag ?? 0
          const shells = parts.shells!
          for (let i = 0; i < shells.length; i++) {
            const sh = shells[i]
            const used = i < 2 - remaining
            const e = clamp((p - .187 - i * .014) / .205, 0, 1)
            sh.visible = open > .02
            if (!used) continue
            if (p < .399) {
              // Extract along the bore first, then tumble below the view.
              sh.position.z += .39 * e - .52 * e * e
              sh.position.y += .156 * e - .72 * e * e
              sh.position.x += (i ? -.33 : .18) * e * e
              sh.rotation.x += 8 * e * e
              sh.rotation.z -= 11 * e * e
              sh.visible = open > .02 && e < .99
            } else {
              sh.visible = i < count
              sh.position.z += .105 * (1 - insert) + .115 * fetch
              sh.position.y += .026 * (1 - insert) - .46 * fetch
              sh.position.x -= .16 * fetch
              sh.rotation.x -= .27 * (1 - insert) + .7 * fetch
            }
          }
          onPart(grip, barrel, (count === 1 ? .0125 : 0) - .16 * fetch,
            .012 + .026 * (1 - insert) - .46 * fetch, .105 * (1 - insert) + .115 * fetch)
          // Cradle the two shells from below. Keep the brass and the
          // open breech clear of the cuff as the thumb seats them.
          grip.x -= .036
          grip.y -= .049 - .033 * insert
          grip.z -= .016 - .024 * insert
          support.lerp(grip, release)
          support.x -= .135 * Math.sin(release * Math.PI)
          left.pose(.86, -.26, -.29, release, .74 - .34 * insert, .72 - .53 * insert, .82)
          A.pz -= .016 * bump(p, .662, .732)
          return true
        }
        case "cjampanili": {
          const feed = interval(p, .176, .321, .724, .839)
          A.rz += .33 * lift - .92 * feed
          A.rx += .095 * lift + .06 * feed
          A.ry += .99 * feed - .46 * lift
          A.px += .136 * feed - .203 * lift
          A.py += .052 * lift - .051 * feed
          A.pz -= .079 * lift + .025 * feed
          workBolt(parts.bolt!, interval(p, .082, .133, .878, .934), interval(p, .129, .206, .812, .88),
            interval(p, 0, .082, .21, .29) + interval(p, .747, .813, .932, 1))
          // Feed the actual number available, from the left under the scope.
          const units = clamp((p - RIFLE_FEED.start) / RIFLE_FEED.duration, 0, 1) * count
          const press = ramp(units % 1, .08, .68)
          const thumb = interval(units % 1, .04, .6, .69, 1)
          const reach = interval(p, .175, .31, .735, .856)
          const fetch = interval(p, .183, .248, .262, .323)
          tray.visible = p > .248 && p < .73
          tray.position.set(-.058 - .189 * fetch, .094 - .33 * fetch, .006 + .04 * fetch)
          tray.rotation.z = .24 + fetch * .45
          tray.children.forEach((round, i) => {
            const ahead = i - Math.floor(units)
            round.visible = i < count && ahead >= 0
            round.position.set(ahead ? -.0125 * (ahead - press) : .052 * press, -.032 * (ahead ? 0 : press), -.024 * (ahead ? 0 : press))
          })
          support.lerp(tray.position, reach)
          support.x -= (.051 - .01 * thumb) * reach + .081 * Math.sin(reach * Math.PI)
          support.y += (-.036 - .019 * thumb) * reach
          support.z -= (.014 + .013 * thumb) * reach
          left.pose(.41 - .22 * thumb, -.39, -.54 + .23 * thumb, reach, .77, .66 - .29 * thumb, .37 + .62 * thumb)
          A.py -= .0055 * thumb
          return true
        }
        case "mulin": {
          // The tin sits on the right of the waterwheel. Keep the left
          // hand on the foregrip to carry its weight while changing it.
          const mag = parts.mag!
          const out = interval(p, .211, .427, .52, .754)
          const low = interval(p, .285, .434, .505, .662)
          const seat = bump(p, .736, .81)
          A.px -= .233 * lift
          A.ry -= .66 * lift
          A.rx += .102 * lift
          A.rz += .37 * lift - .067 * seat
          A.py += .11 * lift - .013 * out
          A.pz -= .076 * lift
          mag.position.x += .099 * out + .087 * low
          mag.position.y -= .015 * out + .52 * low
          mag.position.z += .115 * out
          mag.rotation.z -= .36 * out
          mag.rotation.x += .26 * low
          const hold = interval(p, .062, .192, .823, .974)
          const offset = mag.getObjectByName("mag") ? .105 : .027
          trigger.lerp(onPart(grip, mag, offset, .021, -.02), hold)
          trigger.y -= .105 * Math.sin(Math.PI * hold)
          right.pose(-.48, .24, mag.rotation.z, hold, .64, .54, .8)
          A.px -= .019 * seat
          return true
        }
        case "miedi": {
          const pump = parts.pouch!
          const stroke = clamp((p - PUMP.start) / PUMP.duration, 0, 1) * PUMP.count
          const up = interval(stroke % 1, 0, .445, .47, .93)
          const thud = bump(stroke % 1, .82, 1)
          const hold = interval(p, .035, .218, .805, .975)
          A.rx += .177 * lift - .024 * thud
          A.ry += .608 * lift
          A.rz += .25 * lift
          A.px -= lift * .095
          A.py += .024 * lift - .012 * thud
          A.pz -= .059 * lift
          pump.position.y += .04 * up
          const detailed = !!pump.getObjectByName("pouch")
          support.lerp(onPart(grip, pump, -.009, detailed ? .044 : .029, detailed ? 0 : .07), hold)
          support.x -= .152 * Math.sin(Math.PI * hold)
          support.y += .097 * Math.sin(Math.PI * hold)
          left.pose(-.22, -.33, -1.36, hold, .76 - .17 * thud, .71, .86)
          return true
        }
        case "lanciafrico": {
          const wheel = parts.frico!
          const fetch = interval(p, .08, .254, .287, .533)
          const hold = interval(p, .046, .245, .739, .949)
          const push = ramp(p, .514, .745)
          const slap = bump(p, .71, .813)
          A.px -= .026 * lift
          A.py -= .028 * lift
          A.pz += .054 * lift + .021 * slap
          A.rx += .343 * lift - .038 * slap
          A.ry += .385 * lift
          A.rz -= .163 * lift
          wheel.visible = p >= .254
          wheel.position.x -= .215 * fetch
          wheel.position.y += .147 * (1 - push) - .82 * fetch
          wheel.position.z -= .143 * (1 - push) - .423 * fetch
          wheel.rotation.x = .848 * (1 - push)
          wheel.rotation.y = .426 * fetch
          support.lerp(onPart(grip, wheel, -.066, .02, -.008), hold)
          support.x -= .08 * Math.sin(Math.PI * hold)
          left.pose(.22, -.69, -.13, hold, .66 - .29 * push, .59, .87)
          return true
        }
        case "gjalinis": {
          const [a, b] = HEN_RELOAD.lidOpen, [c, d] = HEN_RELOAD.lidClose
          A.rx -= .139 * lift
          A.rz += .166 * lift
          A.px -= .055 * lift
          A.py -= .029 * lift
          const lid = parts.lid!
          lid.rotation.x += 2.7 * interval(p, a, b, c, d)
          while (hens.length < f.reloadHens) {
            const hen = parts.frico!.clone(true)
            hen.visible = false
            rig.add(hen)
            hens.push(hen)
          }
          support.copy(from).add(tuck)
          const touch = interval(p, 0, a, b, .2) + interval(p, .755, c, d, .983)
          support.lerp(onPart(grip, lid, -.026, .016, -.058), touch)
          left.pose(.82, -.24, -.25, 1, .65, .56, .84)
          for (let i = 0; i < f.reloadHens; i++) {
            const u = henDrop(p, f.reloadHens, i)
            if (u <= 0 || u >= 1) continue
            const hen = hens[i]
            const fall = clamp((u - .5) / (HEN_IN - .5), 0, 1)
            const carry = interval(u, 0, .5, .5, 1)
            hen.visible = u < HEN_IN
            hen.position.lerpVectors(from, over, ramp(u, 0, .5))
            hen.position.y -= .1 * fall * fall
            hen.rotation.set(-1.2 * fall, 0, Math.sin(u * 40) * .22 * (1 - fall))
            hen.scale.setScalar(.75 * (1 - .55 * fall))
            support.lerpVectors(from, over, carry).add(tuck)
            const release = interval(u, .44, .565, .715, .967)
            left.pose(-.27, -.29, .14, 1, .68 - .53 * release, .62 - .49 * release, .88 - .52 * release)
          }
          if (!occupied) parts.frico!.position.z += .06 * (1 - ramp(p, HEN_RELOAD.mouth, .98))
          return p > 0 && p < .985
        }
        default: return model.left !== null
      }
    }
  }
}
