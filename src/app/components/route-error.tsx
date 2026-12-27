import { Button, EmptyState, Layout } from "@astryxdesign/core";
import { isRouteErrorResponse, useRouteError } from "react-router";
import { Page } from "./page";

/** A route that threw or answered 404 shows a plain page, never the router's developer error screen (review major 28). */
export function RouteError() {
  const error = useRouteError();
  return <ErrorPage missing={isRouteErrorResponse(error) && error.status === 404} />;
}

function ErrorPage({ missing }: { missing: boolean }) {
  return (
    <Page me={null}>
      <Layout
        contentWidth={1120}
        padding={6}
        content={
          missing ? (
            <EmptyState title="We could not find that" description="That page does not exist or is not open to you." actions={<Button label="Back to today's board" href="/" variant="primary" />} />
          ) : (
            <EmptyState title="Something went wrong" description="Please try again in a moment." actions={<Button label="Back to today's board" href="/" variant="primary" />} />
          )
        }
      />
    </Page>
  );
}

/** The catch-all route: any path that is not a page, whatever the request asks of it (a POST there arrives as a router error). */
export function NotFoundPage() {
  return <ErrorPage missing />;
}
