import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { registerPwa } from "./pwa";
import { initializePlaybackDiagnostics } from "./services/playbackDiagnostics";

createRoot(document.getElementById("root")!).render(<App />);
initializePlaybackDiagnostics();

// Defer SW + version polling until the browser is idle, after first paint/LCP
const schedule = (cb: () => void) =>
  "requestIdleCallback" in window
    ? (window as any).requestIdleCallback(cb, { timeout: 3000 })
    : setTimeout(cb, 2000);
schedule(() => registerPwa());
