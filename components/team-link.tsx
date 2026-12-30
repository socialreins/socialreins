"use client";

import { createContext, useContext, type ComponentProps } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { MY_TEAM, splitTeamPath, teamPath } from "@/lib/team-path";

// The address segment of the team on screen (its slug, else its code), set by the app shell. Outside the shell, links lead to "my current team".
export const TeamCode = createContext(MY_TEAM);

// Turns an app path ("/posts/new") into its address in the team on screen.
export function useTeamPath() {
  const code = useContext(TeamCode);
  return (path: string) => teamPath(code, path);
}

// A Link to a page of the team on screen. Every link inside the app uses this, never a bare /posts.
export function TeamLink({ href, ...rest }: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  return <Link href={useTeamPath()(href)} {...rest} />;
}

// useRouter whose push and replace take app paths ("/posts") and go to them in the team on screen.
export function useTeamRouter() {
  const router = useRouter();
  const to = useTeamPath();
  const push: typeof router.push = (path, options) => router.push(to(path), options);
  const replace: typeof router.replace = (path, options) => router.replace(to(path), options);
  return { ...router, push, replace };
}

// The page inside the team ("/posts/12" at /t/k7q2mf/posts/12), for marking the current nav item. Needs a Suspense boundary, like usePathname.
export const usePagePath = () => splitTeamPath(usePathname())[1];

// A move on the same page: only the query changes (the open item, a filter), and the page reads that in the browser. The address is
// written here, because Next would first ask the web server for the page again: a round trip before every move, and with no
// connection a full page load, which drops what was typed. False for an address on another page, which is Next's to open.
function moveHere(how: "push" | "replace", url: string, scroll?: boolean) {
  const next = new URL(url, window.location.href);
  if (next.origin !== window.location.origin || next.pathname !== window.location.pathname) return false;
  // The address already shown is no new step for Back.
  if (how === "push" && next.href !== window.location.href) window.history.pushState(null, "", next);
  else window.history.replaceState(null, "", next);
  if (scroll !== false) window.scrollTo(0, 0);
  return true;
}

// useTeamRouter for a page that keeps its state in its query.
export function useQueryRouter() {
  const router = useTeamRouter();
  const to = useTeamPath();
  const push: typeof router.push = (path, options) => void (moveHere("push", to(path), options?.scroll) || router.push(path, options));
  const replace: typeof router.replace = (path, options) => void (moveHere("replace", to(path), options?.scroll) || router.replace(path, options));
  return { ...router, push, replace };
}

// A TeamLink to the same page with another query. Still a link: a new tab, a copied address and the keyboard work as on any other.
export function QueryLink({ href, scroll, ...rest }: Omit<ComponentProps<typeof Link>, "href" | "onNavigate" | "prefetch"> & { href: string }) {
  const url = useTeamPath()(href);
  return <Link href={url} scroll={scroll} prefetch={false} onNavigate={(e) => moveHere("push", url, scroll) && e.preventDefault()} {...rest} />;
}
