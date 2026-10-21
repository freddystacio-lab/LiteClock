import "./app/styles/app.css";
import { AppShell } from "./app/AppShell";
import { OfflineProvider } from "./app/OfflineProvider";
import { AuthProvider } from "./features/auth/AuthProvider";
import { VenueQrScreen } from "./features/qr/VenueQrScreen";
import { VENUE_QR_PATH } from "./lib/qr/venue";

/** La pantalla del local tiene su propia ruta: `/venue/qr`. */
function isVenueQrRoute(): boolean {
  const path = window.location.pathname.replace(/\/+$/, "");
  return path === VENUE_QR_PATH;
}

export default function App() {
  return (
    <OfflineProvider>
      <AuthProvider>{isVenueQrRoute() ? <VenueQrScreen /> : <AppShell />}</AuthProvider>
    </OfflineProvider>
  );
}
