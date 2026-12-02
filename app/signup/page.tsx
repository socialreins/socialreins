import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthPage } from "@/components/auth-page";
import { LoginForm, LoginFormWithError } from "@/components/login-form";

export const metadata: Metadata = {
  title: "Sign up for SocialReins",
  description: "Create a SocialReins account with Google or an email link, or join the waitlist for SocialReins Cloud. A passkey can be added once the account exists.",
  robots: { index: false },
};

export default function Signup() {
  return (
    <AuthPage title="Create your account" terms>
      <Suspense fallback={<LoginForm mode="signup" linkError={null} />}>
        <LoginFormWithError mode="signup" />
      </Suspense>
    </AuthPage>
  );
}
