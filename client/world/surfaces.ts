import type { MapId } from "../../shared/map.ts"
import type { K } from "./scenery.ts"

// Matched albedo/OpenGL normal pairs in public/tex. Assign them to the map's
// material, not the shared texture, so changing level doesn't retint old props.
export const finishes = {
  glemone: {},
  venzone: { pietra: "scaglia", porfido: "selciato", legno: "assi" },
  osoppo: { pietra: "ciottoli", intonaco: "calce", legno: "larice", terra: "ghiaia" },
  predil: { pietra: "scaglia", terra: "ghiaia", legno: "larice", intonaco: "calce" },
  trincee: { pietra: "ciottoli", legno: "tavole", terra: "fango", sacs: "tela" },
  maran: { sacs: "tela", pietra: "ciottoli", legno: "tavole", intonaco: "calce" },
  sagre: { pietra: "scaglia", porfido: "selciato", legno: "assi" }
} as const satisfies Record<MapId, Partial<Record<K, string>>>
