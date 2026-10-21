/** Tipos de la pantalla de marcado. */
import type { Assurance, MarkKind } from "../../lib/api";

/** Último marcado visible en pantalla. `assurance` es null si la marca sigue en cola. */
export type LastMarkView = {
  kind: MarkKind;
  markedAt: number;
  /** Garantía que devolvió el servidor. Nunca se inventa. */
  assurance: Assurance | null;
  /** `true` si la marca está guardada en el dispositivo y pendiente de enviar. */
  pending: boolean;
};
