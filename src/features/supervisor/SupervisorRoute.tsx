/**
 * Ruta directa del panel de supervisor: `/supervisor`.
 *
 * Estado de sesión fuera del armazón (AppShell): quien abre la ruta sin sesión ve
 * el login y, con sesión sin local activo, el selector de local. Así un trabajador
 * que entra a /supervisor ve el aviso de 403 del propio panel y no datos ajenos.
 */
import { LoginScreen } from "../auth/LoginScreen";
import { VenuePicker } from "../auth/VenuePicker";
import { useAuth } from "../auth/AuthProvider";
import { SupervisorScreen } from "./SupervisorScreen";

export function SupervisorRoute() {
  const { status, session } = useAuth();
  if (status === "anonymous" || !session?.authenticated) return <LoginScreen />;
  if (session?.needsVenueSelection) return <VenuePicker />;
  return <SupervisorScreen />;
}
