/**
 * Armazón de la PWA del trabajador.
 *
 * Decide qué pantalla se muestra según el estado de la sesión, muestra el aviso de
 * conexión y la navegación entre Marcar, Turnos, Horas, Planificar y Ajustes.
 */
import { useEffect, useState } from "react";
import { LoginScreen } from "../features/auth/LoginScreen";
import { VenuePicker } from "../features/auth/VenuePicker";
import { useAuth } from "../features/auth/AuthProvider";
import { MyHoursScreen } from "../features/hours/MyHoursScreen";
import { VenueHoursScreen } from "../features/hours/VenueHoursScreen";
import { MarkScreen } from "../features/marks/MarkScreen";
import { MyShiftsScreen } from "../features/shifts/MyShiftsScreen";
import { PlanningScreen } from "../features/shifts/PlanningScreen";
import { ReportsScreen } from "../features/reports/ReportsScreen";
import { SupervisorScreen } from "../features/supervisor/SupervisorScreen";
import { useOffline } from "./OfflineProvider";
import { SettingsScreen } from "./screens/SettingsScreen";

type View =
  | "mark"
  | "shifts"
  | "planning"
  | "hours"
  | "venueHours"
  | "reports"
  | "supervisor"
  | "settings";

function OfflineBanner() {
  return (
    <p className="banner banner-offline" role="status">
      Sin conexión. Se guardará y se enviará al volver
    </p>
  );
}

export function AppShell() {
  const { status, session, error, refresh } = useAuth();
  const { online, notices, pending, sync, dismissNotice } = useOffline();
  const [view, setView] = useState<View>("mark");

  // Planificar solo existe para quien puede administrar los turnos de la sede.
  const canPlan = session?.permissions.includes("shift:manage") ?? false;
  // Las horas propias existen para quien puede ver su resumen; las de la sede, para
  // quien puede ver el resumen del local.
  const canSeeHours = session?.permissions.includes("report:read:self") ?? false;
  const canSeeVenueHours = session?.permissions.includes("report:read:venue") ?? false;

  // La pantalla de reportes (resumen del período y CSV) es para quien ve datos de la
  // sede; un trabajador con `report:read:self` ya tiene sus horas en «Mis horas».
  const canSeeReports = canSeeVenueHours;

  // El panel de supervisión solo existe para quien ve las marcas de la sede.
  const canSupervise = session?.permissions.includes("mark:read:venue") ?? false;

  // Al volver la conexión se manda la cola pendiente.
  useEffect(() => {
    if (online && status === "authenticated") void sync();
  }, [online, status, sync]);

  // Si la sesión pierde el permiso (por ejemplo, al cambiar de sede), las vistas que
  // dependen de él dejan de estar disponibles.
  useEffect(() => {
    if (!canPlan && view === "planning") setView("shifts");
    if (!canSeeHours && view === "hours") setView("shifts");
    if (!canSeeVenueHours && view === "venueHours") setView("shifts");
    if (!canSeeReports && view === "reports") setView("shifts");
  }, [canPlan, canSeeHours, canSeeVenueHours, canSeeReports, view]);

  // Igual con el panel de supervisión: sin permiso vuelve a los turnos propios.
  useEffect(() => {
    if (!canSupervise && view === "supervisor") setView("shifts");
  }, [canSupervise, view]);

  if (status === "loading") {
    return (
      <main className="app-loading" role="status">
        {!online ? <OfflineBanner /> : null}
        Cargando…
      </main>
    );
  }

  if (status === "error") {
    return (
      <main className="auth-screen">
        <div className="auth-card">
          <h1 className="auth-title">LiteClock</h1>
          {!online ? <OfflineBanner /> : null}
          <p className="message message-error" role="alert">
            {error ?? "El servidor no respondió como se esperaba."}
          </p>
          <button
            className="button button-secondary button-block"
            type="button"
            onClick={() => void refresh()}
          >
            Reintentar
          </button>
        </div>
      </main>
    );
  }

  if (status === "anonymous") return <LoginScreen />;
  if (session?.needsVenueSelection) return <VenuePicker />;

  return (
    <div className="app">
      <header className="app-header">
        <h1 className="app-title">LiteClock</h1>
        <p className="app-venue">{session?.activeVenue?.name ?? "Sin local seleccionado"}</p>
      </header>

      {!online ? <OfflineBanner /> : null}

      {notices.map((notice, index) => (
        <p key={`${notice.text}-${index}`} className={`banner banner-${notice.tone}`} role="status">
          <span>{notice.text}</span>
          <button
            className="banner-close"
            type="button"
            aria-label="Cerrar aviso"
            onClick={() => dismissNotice(index)}
          >
            ×
          </button>
        </p>
      ))}

      <main className="app-main">
        {view === "mark" ? <MarkScreen /> : null}
        {view === "shifts" ? <MyShiftsScreen /> : null}
        {view === "planning" ? <PlanningScreen /> : null}
        {view === "hours" ? <MyHoursScreen /> : null}
        {view === "venueHours" ? <VenueHoursScreen /> : null}
        {view === "reports" ? <ReportsScreen /> : null}
        {view === "supervisor" ? <SupervisorScreen /> : null}
        {view === "settings" ? <SettingsScreen /> : null}
      </main>

      <nav className="app-nav" aria-label="Secciones">
        <button
          className={`nav-button${view === "mark" ? " nav-button-active" : ""}`}
          type="button"
          aria-current={view === "mark" ? "page" : undefined}
          onClick={() => setView("mark")}
        >
          Marcar
        </button>
        <button
          className={`nav-button${view === "shifts" ? " nav-button-active" : ""}`}
          type="button"
          aria-current={view === "shifts" ? "page" : undefined}
          onClick={() => setView("shifts")}
        >
          Turnos
        </button>
        {canSeeHours ? (
          <button
            className={`nav-button${view === "hours" ? " nav-button-active" : ""}`}
            type="button"
            aria-current={view === "hours" ? "page" : undefined}
            onClick={() => setView("hours")}
          >
            Mis horas
          </button>
        ) : null}
        {canSeeVenueHours ? (
          <button
            className={`nav-button${view === "venueHours" ? " nav-button-active" : ""}`}
            type="button"
            aria-current={view === "venueHours" ? "page" : undefined}
            onClick={() => setView("venueHours")}
          >
            Horas sede
          </button>
        ) : null}
        {canSeeReports ? (
          <button
            className={`nav-button${view === "reports" ? " nav-button-active" : ""}`}
            type="button"
            aria-current={view === "reports" ? "page" : undefined}
            onClick={() => setView("reports")}
          >
            Reportes
          </button>
        ) : null}
        {canPlan ? (
          <button
            className={`nav-button${view === "planning" ? " nav-button-active" : ""}`}
            type="button"
            aria-current={view === "planning" ? "page" : undefined}
            onClick={() => setView("planning")}
          >
            Planificar
          </button>
        ) : null}
        {canSupervise ? (
          <button
            className={`nav-button${view === "supervisor" ? " nav-button-active" : ""}`}
            type="button"
            aria-current={view === "supervisor" ? "page" : undefined}
            onClick={() => setView("supervisor")}
          >
            Supervisión
          </button>
        ) : null}
        <button
          className={`nav-button${view === "settings" ? " nav-button-active" : ""}`}
          type="button"
          aria-current={view === "settings" ? "page" : undefined}
          onClick={() => setView("settings")}
        >
          Ajustes
          {pending > 0 ? <span className="nav-badge">{pending}</span> : null}
        </button>
      </nav>
    </div>
  );
}
