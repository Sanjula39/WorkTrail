import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { redisConfig } from "@/lib/kv";
import { mode, onVercel } from "@/lib/mode";

export const metadata: Metadata = { title: "Sign in" };
/** Decided per request: the mode comes from .env.local and must not be fixed at build time. */
export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  denied: "Sign-in was cancelled on the Atlassian page.",
  state: "That sign-in link expired or was opened in another browser. Try again.",
  code: "Atlassian didn't send a sign-in code. Try again.",
  site: "Your Atlassian account isn't on one of the Jira sites WorkTrail is set up for. Ask the person who runs it to add your company's Jira address.",
  config: "WorkTrail isn't fully set up yet: JIRA_DOMAIN is missing.",
  scopes: "WorkTrail needs permission to read your Jira work. Accept all the permissions on the Atlassian page.",
  failed: "Sign-in didn't complete. Try again.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  if (mode() !== "oauth") redirect("/");
  const { error, next } = await searchParams;
  const href = next ? `/api/auth/login?next=${encodeURIComponent(next)}` : "/api/auth/login";
  const storageMissing = onVercel() && !redisConfig();
  const shown = storageMissing
    ? "WorkTrail can't save sign-ins yet. In the Vercel project, open Storage, connect Upstash Redis, then redeploy."
    : error
      ? (ERRORS[error] ?? ERRORS.failed)
      : null;

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-card p-7 text-center shadow-sm">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon.svg" alt="" className="mx-auto h-12 w-12" />
        <h1 className="mt-4 text-xl font-light text-ink">WorkTrail</h1>
        <p className="mt-1 text-sm text-faint">Everything you&apos;ve been assigned, in one place.</p>

        {shown && (
          <p role="alert" className="mt-5 rounded-xl bg-sand-wash px-4 py-3 text-left text-sm text-sand-ink">
            {shown}
          </p>
        )}

        <a
          href={href}
          className="mt-6 flex w-full items-center justify-center rounded-full bg-[#0052CC] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#0747A6]"
        >
          Sign in with Atlassian
        </a>
        <p className="mt-4 text-xs leading-relaxed text-faint">
          You approve WorkTrail on Atlassian&apos;s own page. It never sees your password, only reads your
          tickets, and never changes anything in Jira. Only you can see your dashboard.
        </p>
      </div>
    </main>
  );
}
