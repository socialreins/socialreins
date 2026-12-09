"use client";

import { useEffect, useState } from "react";
import { TeamLink as Link } from "@/components/team-link";
import { getMe } from "@/lib/auth";

// The header's right edge. Signed out: Sign in, then Get started (/signup creates the account, or joins the waitlist
// while sign-ups are closed). Once the API says this browser has a session, both give way to one Open Dashboard.
// Sign in hides below a tablet: /signup links to /login for people who have an account.
export function SessionActions({ linkClass, buttonClass }: { linkClass: string; buttonClass: string }) {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    getMe().then((r) => setSignedIn(typeof r === "object"));
  }, []);
  return signedIn ? (
    <Link href="/home" className={buttonClass}>
      Open Dashboard<span aria-hidden="true">→</span>
    </Link>
  ) : (
    <>
      <Link href="/login" className={`${linkClass} max-md:hidden`}>
        Sign in
      </Link>
      <Link href="/signup" className={buttonClass}>
        Get started
      </Link>
    </>
  );
}
