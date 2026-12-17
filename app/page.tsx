import Dashboard from "@/components/Dashboard";
import { mode, onVercel } from "@/lib/mode";

export const dynamic = "force-dynamic";

export default function Home() {
  const m = mode();
  if (m === "setup") {
    return (
      <main className="mx-auto max-w-xl px-4 py-16">
        <h1 className="text-2xl font-light">WorkTrail isn&apos;t set up yet</h1>
        {onVercel() ? (
          <p className="mt-3 text-soft">
            In the Vercel project, add <code>ATLASSIAN_CLIENT_ID</code>, <code>ATLASSIAN_CLIENT_SECRET</code>,{" "}
            <code>WORKTRAIL_SECRET</code> and <code>JIRA_DOMAIN</code> under Settings → Environment Variables, then redeploy.
            The personal API token option isn&apos;t available on a hosted site because it has no sign-in. README.md has the steps.
          </p>
        ) : (
          <p className="mt-3 text-soft">
            Copy <code>.env.example</code> to <code>.env.local</code> and fill in either the Atlassian sign-in values or your
            personal API token, then restart. To look around first, run <code>npm run demo</code>. README.md has the steps.
          </p>
        )}
      </main>
    );
  }
  return <Dashboard />;
}
