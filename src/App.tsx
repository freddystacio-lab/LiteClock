import "./app/styles/app.css";
import { AppShell } from "./app/AppShell";
import { OfflineProvider } from "./app/OfflineProvider";
import { AuthProvider } from "./features/auth/AuthProvider";
import { SupervisorRoute } from "./features/supervisor/SupervisorRoute";
import { VenueQrScreen } from "./features/qr/VenueQrScreen";
import { VENUE_QR_PATH } from "./lib/qr/venue";

/** La pantalla del local tiene su propia ruta: `/venue/qr`. */
function isVenueQrRoute(): boolean {
  const path = window.location.pathname.replace(/\/+$/, "");
  return path === VENUE_QR_PATH;
}

/** El panel de supervisor también es una ruta directa: `/supervisor`. */
function isSupervisorRoute(): boolean {
  const path = window.location.pathname.replace(/\/+$/, "");
  return path === "/supervisor";
}

export default function App() {
  return (
    <OfflineProvider>
      <AuthProvider>
        {isVenueQrRoute() ? (
          <VenueQrScreen />
        ) : isSupervisorRoute() ? (
          <SupervisorRoute />
        ) : (
          <AppShell />
        )}
      </AuthProvider>
    </OfflineProvider>
  );
}
