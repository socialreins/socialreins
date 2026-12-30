// What a signed-in page does when a request of its start is lost: /auth/me is asked again (components/app-shell.tsx), and a script file that
// never arrives gets a message with a reload button, since no app code runs to say so.

import { MY_TEAM } from "@/lib/team-path";

// The waits between tries of /auth/me, in ms: seven tries over about 15 seconds, then the person or a returning connection asks.
const PAUSES = [500, 1000, 2000, 4000, 4000, 4000];

// How long to wait after this many lost tries, or null to stop. A quarter either way, so browsers that lost the server together don't return together.
export function retryPause(tries: number, random = Math.random()): number | null {
  const pause = PAUSES[tries - 1];
  return pause === undefined ? null : Math.round(pause * (0.75 + random / 2));
}

// The first /auth/me of a signed-in page, sent from <head> while the app's scripts are still on their way: brain's address, then exactly the
// call the shell would make (getMe in lib/auth.ts takes this one as its first try, so there is one, not two). Public and sign-in pages are
// not in the list and ask nothing, nor does a script that runs after the shell's check (null: taken). It is let go with the page, so a page
// that comes back from the browser's cache asks afresh.
export type EarlyMe = { url: string; path: string; team: string | null; at: number; res: Promise<Response> };
export const earlyMeScript = (brain: string) => `(function(w,p){var m=/^\\/(?:t\\/([^/]+)|profile|security|admin)(?:\\/|$)/.exec(p);if(!m||"__earlyMe" in w)return;
try{var t=m[1]&&m[1]!=="${MY_TEAM}"?m[1].toLowerCase():null,u=${JSON.stringify(`${brain}/auth/me`).replace(/</g, "\\u003c")},r=fetch(u,{credentials:"include",headers:t?{"X-Team":t}:{},signal:AbortSignal.timeout(10000)});
r.catch(function(){});w.__earlyMe={url:u,path:p,team:t,at:Date.now(),res:r};w.addEventListener("pagehide",function(){w.__earlyMe=null})}catch(e){}})(window,location.pathname)`;

// How long an app page may take to start running before it offers a reload.
export const SLOW_MS = 20_000;

// Inline in <head> (app/layout.tsx), so it runs before any script file is asked for and carries the request's CSP nonce.
// `data-stuck` on <html> shows the shell's hidden StartNote: "failed" when a script file was lost, "slow" while the shell has not run in time.
// It never reloads by itself on a failure, only when the connection comes back to a page that failed to start, so it can't loop.
// `data-started` ends it: set by the shell with the first page or when it goes away, or here on a page without the shell.
export const startupScript = `(function(d,w){var h=d.documentElement,s=h.dataset;function stuck(v){if(!("started" in s))s.stuck=v}
w.addEventListener("error",function(e){var t=e.target;if(t&&t.tagName==="SCRIPT"&&/\\/_next\\/|\\/config\\.js/.test(t.src))stuck("failed")},true);
w.addEventListener("online",function(){if(s.stuck==="failed")w.location.reload()});
d.addEventListener("click",function(e){if(e.target.closest&&e.target.closest("[data-reload]"))w.location.reload()});
d.addEventListener("DOMContentLoaded",function(){if(!d.querySelector(".app-root")){s.started="";delete s.stuck}});
setTimeout(function(){if(!("app" in s)&&!s.stuck)stuck("slow")},${SLOW_MS})})(document,window)`;
