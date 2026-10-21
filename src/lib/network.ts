/**
 * Estado de red del dispositivo.
 *
 * `navigator.onLine` solo dice si hay interfaz de red, no si el servidor responde.
 * Por eso la app además trata un fallo de red al enviar como "sin conexión" y encola
 * la marca.
 */

/** `true` cuando el dispositivo cree que tiene red. */
export function isOnline(): boolean {
  if (typeof navigator === "undefined") return true;
  return navigator.onLine !== false;
}

/** Escucha los cambios de conexión. Devuelve la función para dejar de escuchar. */
export function subscribeToConnection(onChange: (online: boolean) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const goOnline = () => onChange(true);
  const goOffline = () => onChange(false);
  window.addEventListener("online", goOnline);
  window.addEventListener("offline", goOffline);
  return () => {
    window.removeEventListener("online", goOnline);
    window.removeEventListener("offline", goOffline);
  };
}
