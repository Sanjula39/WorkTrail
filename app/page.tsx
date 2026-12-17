import Dashboard from "@/components/Dashboard";
import { mode } from "@/lib/mode";

export const dynamic = "force-dynamic";

export default function Home() {
  const m = mode();
  if (m === "setup") {
    return (
      <main className="mx-auto max-w-xl px-4 py-16">
        <h1 className="text-2xl font-light">WorkTrail isn&apos;t set up yet</h1>
        <p className="mt-3 text-soft">
          Copy <code>.env.example</code> to <code>.env.local</code> and fill in either the Atlassian sign-in values or your
          personal API token, then restart. To look around first, run <code>npm run demo</code>. README.md has the steps.
        </p>
      </main>
    );
  }
  return <Dashboard />;
}
