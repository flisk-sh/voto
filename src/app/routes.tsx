import { RouteError } from "./components/route-error";
import { badgeLoader, boardLoader, claimFinderLoader, claimLoader, guideLoader, listingLoader, modCaseLoader, modQueueLoader, myLaunchesLoader, myResultsLoader, noticeLoader, reportLoader, resultsLoader, signInLoader, submitFormLoader, submitLinkLoader } from "./loaders";
import { routeComponents } from "./route-components";

const loaders: Record<string, unknown> = {
  "SCR-01": boardLoader, "SCR-02": resultsLoader, "SCR-03": listingLoader, "SCR-04": signInLoader, "SCR-05": submitLinkLoader, "SCR-06": submitFormLoader,
  "SCR-07": myLaunchesLoader, "SCR-08": myResultsLoader, "SCR-09": badgeLoader, "SCR-10": claimLoader, "SCR-11": reportLoader, "SCR-12": modQueueLoader,
  "SCR-13": modCaseLoader, "SCR-14": noticeLoader, "SCR-15": guideLoader,
};

/** The page routes with their server loaders (the browser bundle uses route-components.tsx, which has none). */
export const pageRoutes = routeComponents.map((r) => ({ ...r, loader: loaders[r.id] as never }));

/** Addresses that only lead to a page: the browser bundle never needs them. */
export const redirectRoutes = [{ id: "CLAIM_FINDER", path: "/claim", loader: claimFinderLoader as never, ErrorBoundary: RouteError }];
