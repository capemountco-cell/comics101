import { createFileRoute, redirect } from "@tanstack/react-router";

// The chat moved to "/". Keep old links, bookmarks and in-flight Stripe returns
// (`/chat?paid=...`) working by sending them there with the same query string.
export const Route = createFileRoute("/chat")({
  beforeLoad: ({ location }) => {
    throw redirect({ href: `/${location.searchStr}`, replace: true });
  },
});
