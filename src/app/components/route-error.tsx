import { Banner, Button, Heading, VStack } from "@astryxdesign/core";
import { isRouteErrorResponse, useRouteError } from "react-router";
import { Page } from "./page";

/** A route that threw or answered 404 shows a plain page, never the router's developer error screen (review major 28). */
export function RouteError() {
  const error = useRouteError();
  const missing = !error || (isRouteErrorResponse(error) && error.status === 404); // no error at all: the catch-all route
  return (
    <Page me={null}>
      <VStack gap={3}>
        <Heading level={1}>{missing ? "We could not find that" : "Something went wrong"}</Heading>
        <Banner status={missing ? "info" : "error"} title={missing ? "That page does not exist or is not open to you." : "Please try again in a moment."} />
        <Button label="Back to today's board" href="/" />
      </VStack>
    </Page>
  );
}

/** The catch-all route: any path that is not a page. */
export function NotFoundPage() {
  return <RouteError />;
}
