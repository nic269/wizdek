"use client";

import dynamic from "next/dynamic";

// GraphiQL edits with Monaco, which needs the browser; it is never rendered
// on the server.
const GraphqlConsole = dynamic(
  () => import("./graphql-console").then((module) => module.GraphqlConsole),
  {
    loading: () => (
      <p className="text-wz-fg-4 px-8 pt-10" role="status">
        Loading console…
      </p>
    ),
    ssr: false,
  }
);

export function ConsoleLoader({ userId }: { userId: string }) {
  return <GraphqlConsole userId={userId} />;
}
