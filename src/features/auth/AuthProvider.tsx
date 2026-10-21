/**
 * Sesión del trabajador: login, sedes disponibles y sede activa.
 *
 * La sede activa la decide el servidor (cookie firmada). El cliente solo la elige
 * cuando la sesión tiene más de una sede; nunca filtra datos por sede desde el
 * navegador.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  ApiError,
  getAuthSession,
  getSessionContext,
  selectVenue as selectVenueRequest,
  signIn as signInRequest,
  signOut as signOutRequest,
  type SessionContext,
} from "../../lib/api";

export type AuthStatus = "loading" | "anonymous" | "authenticated" | "error";

export type AuthContextValue = {
  status: AuthStatus;
  session: SessionContext | null;
  /** Mensaje para mostrar cuando el backend no entrega el contexto de sesión. */
  error: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  selectVenue: (venueId: string) => Promise<void>;
  refresh: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [session, setSession] = useState<SessionContext | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setStatus("loading");
    setError(null);
    try {
      const context = await getSessionContext();
      setSession(context);
      setStatus(context.authenticated ? "authenticated" : "anonymous");
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "ENDPOINT_MISSING") {
        // El backend no expone el contexto de sesión: se comprueba al menos la sesión
        // de autenticación para no dejar a la persona sin salida.
        try {
          const user = await getAuthSession();
          setSession({
            authenticated: Boolean(user),
            user,
            venues: [],
            activeVenue: null,
            permissions: [],
            needsVenueSelection: false,
          });
          setStatus(user ? "error" : "anonymous");
          setError(
            "El servidor no expone el contexto de sesión (GET /api/session). " +
              "Sin ese endpoint no se pueden elegir las sedes ni marcar.",
          );
        } catch {
          setSession(null);
          setStatus("anonymous");
        }
        return;
      }
      if (caught instanceof ApiError && caught.status === 401) {
        setSession(null);
        setStatus("anonymous");
        return;
      }
      // Sin red: la app abre igual y avisa con el banner de conexión.
      setSession(null);
      setStatus("anonymous");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      await signInRequest(email, password);
      await refresh();
    },
    [refresh],
  );

  const signOut = useCallback(async () => {
    await signOutRequest();
    setSession(null);
    setStatus("anonymous");
  }, []);

  const selectVenue = useCallback(
    async (venueId: string) => {
      await selectVenueRequest(venueId);
      await refresh();
    },
    [refresh],
  );

  const value = useMemo<AuthContextValue>(
    () => ({ status, session, error, signIn, signOut, selectVenue, refresh }),
    [status, session, error, signIn, signOut, selectVenue, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth debe usarse dentro de AuthProvider.");
  return value;
}
