export const LOOKS = {
  cumo: "Cumò",
  ver: "Vêr"
} as const
export type LookId = keyof typeof LOOKS
export const LOOK_IDS = Object.keys(LOOKS) as LookId[]

const STORE = "sparedut.look"
const isLook = (s: string | null): s is LookId => !!s && s in LOOKS

/** `?look=` wins and is remembered; otherwise the last one chosen. */
export function lookFromUrl(
  search = location.search,
  storage: Pick<Storage, "getItem" | "setItem"> = localStorage
): LookId {
  const q = new URLSearchParams(search).get("look")
  if (isLook(q)) {
    storage.setItem(STORE, q)
    return q
  }
  const saved = storage.getItem(STORE)
  return isLook(saved) ? saved : "ver"
}

/** The address a look is chosen at: the same page, everything it carries kept, with `?look=`. */
export function lookAddress(href: string, id: LookId): string {
  const url = new URL(href)
  url.searchParams.set("look", id)
  return url.href
}

/**
 * Chooses a look from the menu: remembered, then the page reloads with it, since a look is
 * set up once with the renderer.
 */
export function chooseLook(id: LookId) {
  localStorage.setItem(STORE, id)
  location.assign(lookAddress(location.href, id))
}
