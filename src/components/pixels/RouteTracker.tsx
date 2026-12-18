import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { usePixels, trackKwaiPageView } from "@/lib/pixels";

/**
 * Fires `page_view` on every route change, respecting the toggles
 * configured in /admin/pixels. Mount once inside <BrowserRouter>.
 */
export function RouteTracker() {
  const location = useLocation();
  const { track, settings } = usePixels();
  const lastTrackedRoute = useRef<string | null>(null);

  useEffect(() => {
    if (!settings) return;
    const routeKey = `${location.pathname}${location.search}`;
    if (lastTrackedRoute.current === routeKey) return;
    lastTrackedRoute.current = routeKey;
    track("page_view");
    if (settings.kwai_enabled && settings.kwai_pixel_id) {
      trackKwaiPageView();
    }
  }, [location.pathname, location.search, settings, track]);

  return null;
}
