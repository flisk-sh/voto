// The page routes without any server code: the browser bundle imports only this (loaders read D1 and live in routes.tsx).

import { RouteError } from "./components/route-error";
import BadgeRoute from "./routes/badge";
import BoardRoute from "./routes/board";
import ClaimRoute from "./routes/claim";
import DayResultsRoute from "./routes/dayResults";
import GuideRoute from "./routes/guide";
import ListingRoute from "./routes/listing";
import ModCaseRoute from "./routes/modCase";
import ModQueueRoute from "./routes/modQueue";
import MyLaunchesRoute from "./routes/myLaunches";
import MyResultsRoute from "./routes/myResults";
import NoticeRoute from "./routes/notice";
import ReportRoute from "./routes/report";
import SignInRoute from "./routes/signIn";
import SubmitFormRoute from "./routes/submitForm";
import SubmitLinkRoute from "./routes/submitLink";

export const routeComponents = [
  { id: "SCR-01", path: "/", Component: BoardRoute, ErrorBoundary: RouteError },
  { id: "SCR-02", path: "/days/:day", Component: DayResultsRoute, ErrorBoundary: RouteError },
  { id: "SCR-03", path: "/listings/:listingId", Component: ListingRoute, ErrorBoundary: RouteError },
  { id: "SCR-04", path: "/sign-in", Component: SignInRoute, ErrorBoundary: RouteError },
  { id: "SCR-05", path: "/submit", Component: SubmitLinkRoute, ErrorBoundary: RouteError },
  { id: "SCR-06", path: "/submit/form", Component: SubmitFormRoute, ErrorBoundary: RouteError },
  { id: "SCR-07", path: "/me/launches/:tab?", Component: MyLaunchesRoute, ErrorBoundary: RouteError },
  { id: "SCR-08", path: "/me/launches/:launchId/results", Component: MyResultsRoute, ErrorBoundary: RouteError },
  { id: "SCR-09", path: "/me/launches/:launchId/badge", Component: BadgeRoute, ErrorBoundary: RouteError },
  { id: "SCR-10", path: "/claim/:listingId", Component: ClaimRoute, ErrorBoundary: RouteError },
  { id: "SCR-11", path: "/listings/:listingId/report", Component: ReportRoute, ErrorBoundary: RouteError },
  { id: "SCR-12", path: "/mod", Component: ModQueueRoute, ErrorBoundary: RouteError },
  { id: "SCR-13", path: "/mod/cases/:caseId", Component: ModCaseRoute, ErrorBoundary: RouteError },
  { id: "SCR-14", path: "/me/notice", Component: NoticeRoute, ErrorBoundary: RouteError },
  { id: "SCR-15", path: "/guide", Component: GuideRoute, ErrorBoundary: RouteError },
];
