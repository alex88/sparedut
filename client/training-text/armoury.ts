/** Station 6's instructions. The Friulian is provisional: the owner reviews it. */
import type { StepTexts } from "./types.ts"

export const ARMOURY_TEXT: StepTexts<"armoury"> = {
  fur: {
    choosePrimary: (c) => `Vierç la armarie cun ${c} e sielç une altre arme principâl. Chi e cambie daurman. In partide tu le sielzis te Adunade e dal menù tu puedis sielzi chê pe prossime vite.`
  },
  it: {
    choosePrimary: (c) => `Apri l'armeria con ${c} e scegli un'altra arma principale. Qui cambia subito. In partita la scegli all'Adunata e dal menu puoi scegliere quella per la prossima vita.`
  }
}
