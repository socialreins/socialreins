import type { Metadata } from "next";
import { AuthPage } from "@/components/auth-page";
import { EmailLinkForm } from "@/components/email-link-form";

export const metadata: Metadata = {
  title: "Sign up with email",
  description: "Create a SocialReins account with an email link: we send a one-time sign-in link, and the account is ready when you open it. No password is set.",
  robots: { index: false },
};

export default function SignupEmail() {
  return (
    <AuthPage title="Sign up with Email" terms>
      <EmailLinkForm mode="signup" />
    </AuthPage>
  );
}
