import "./app/styles/app.css";
import { AppShell } from "./app/AppShell";
import { OfflineProvider } from "./app/OfflineProvider";
import { AuthProvider } from "./features/auth/AuthProvider";

export default function App() {
  return (
    <OfflineProvider>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </OfflineProvider>
  );
}
