# Weapons modelled in Blender

Each `<id>.py` builds one design using `kit.py` and the shared finishes and ornaments
in `workshop/`. Vêr loads `client/public/models/<id>.glb`. Cumò uses
`client/public/carvings/<id>.glb`, a compact copy included in the offline installation.
Both replace the stand-ins from `client/models/weapons.ts` as the files arrive.

```sh
pnpm models                   # all of them
bun scripts/models.ts mandi   # one
# with Cycles previews
/Applications/Blender.app/Contents/MacOS/Blender -b --python assets/blender/mandi.py -- client/public/models/mandi.glb /tmp/previews
```

The game matches the `body` node and each moving node to the names in the builder’s
`parts` object. Array items carry a numeric suffix. Keep the rest pose, the `muzzle`
marker and the optional `left` marker aligned with the procedural stand-in.

## Surface details

Each design has its own reliefs, from the Cramâr’s edelweiss to the Panel’s mountain
inlay. The exporter bakes contact shadows into the active `Patina` colour layer.
The textured file includes a simplified `far` mesh for other players and world props.
The browser adds patina and fine scratches to untextured metal.

The compact export simplifies each animated piece separately and folds its material
tints into the vertex colours. It drops image maps and UVs, keeping one material for
the entire design. The distant copy shares this geometry.

## Textures (`tex/`)

The exporter packs the textures a design uses into its Vêr file. The following
sets come from [Poly Haven](https://polyhaven.com) under CC0.

| Files | Asset |
|---|---|
| `walnut_*` | `american_walnut_veneer` |
| `hessian_*` | `hessian_230` |
| `mescul_beech_*` | `ash_veneer` |
| `mescul_leather_*`, `lanciafrico_leather_*` | `brown_leather` |
| `mulin_stone_*` | `rough_concrete` |

The others (`doplete-scroll_*`, `cjampanili-stone_*`, `miedi_copper_*`, `lanciafrico_copper_n`,
`lanciafrico_frico_*`) are hand-authored texture sets stored alongside the sources.

## Il Cjampanili

The four clock faces, the open gallery with the bell, and the terracotta spire
are part of the silhouette in `cjampanili.py`. The `bell` node pivots at the oak beam.
Keep it separate from `far` so the game can animate a copy for each traveller.
Check the top of the tower in
both exports after changing the simplification budget. The first-person preview
is at `/preview/models.html?look=ver&w=cjampanili&still` on the Vite server.
