// Runs WorkTrail with made-up sample tickets, no Jira needed: `npm run demo`.
import { spawn } from "node:child_process";

const child = spawn("npx", ["next", "dev", "--hostname", "127.0.0.1", "--port", "3200"], {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, WORKTRAIL_DEMO: "1" },
});
child.on("exit", (code) => process.exit(code ?? 0));
