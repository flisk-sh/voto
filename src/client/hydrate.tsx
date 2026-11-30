// Takes over the server-rendered page (ADR-0002). Kept apart from entry.tsx so a test can run the very same code in a DOM.
import { Theme } from "@astryxdesign/core/theme";
import { hydrateRoot, type Root } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { votoTheme } from "../../theme/theme-voto";
import { DeviceHint } from "../app/components/device";
import { NotFoundPage } from "../app/components/route-error";
import { routeComponents } from "../app/route-components";

/** Hydrates the page in `doc` with the loader data the server left in it. Returns null when the page carries no data (an error page). */
export function hydrateApp(doc: Document, onRecoverableError?: (error: unknown) => void): Root | null {
  const data = doc.getElementById("voto-data");
  const root = doc.getElementById("root");
  if (!data || !root) return null;
  const { loaderData, phone } = JSON.parse(data.textContent ?? "{}") as { loaderData?: Record<string, unknown>; phone?: boolean };
  const router = createBrowserRouter([...routeComponents, { id: "NOT_FOUND", path: "*", Component: NotFoundPage }], { hydrationData: { loaderData: loaderData ?? {} } });
  return hydrateRoot(
    root,
    <DeviceHint.Provider value={phone === true}>
      <Theme theme={votoTheme} mode="light">
        <RouterProvider router={router} />
      </Theme>
    </DeviceHint.Provider>,
    onRecoverableError ? { onRecoverableError } : undefined,
  );
}
