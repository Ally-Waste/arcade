// Connects this repository to Cloudflare Workers Builds through the Builds
// API: production deploys from main, preview versions for every other branch
// (Workers Builds comments the preview URL on the pull request).
//
// One-time prerequisites, dashboard only:
//   1. Install the Cloudflare GitHub App for the Ally-Waste org:
//      Workers & Pages > ally-arcade > Settings > Builds > Connect > GitHub.
//   2. A user-scoped API token (account-scoped tokens are rejected) with
//      Workers Builds Configuration: Edit and Workers Scripts: Read.
//   3. The Worker must already exist: `npx wrangler deploy` once.
//
//   CLOUDFLARE_API_TOKEN=... node tools/connect-builds.mjs
//
// Safe to rerun: it reuses an existing repository connection and skips a
// trigger whose name already exists.

import { execSync } from "node:child_process";

const token = process.env.CLOUDFLARE_API_TOKEN;
if (!token) throw new Error("Set CLOUDFLARE_API_TOKEN (user-scoped, Workers Builds Configuration: Edit, Workers Scripts: Read)");
const account = process.env.CLOUDFLARE_ACCOUNT_ID ?? "690ddc47dd4158e98a1a74117e36c4c9";
const worker = process.env.WORKER_NAME ?? "ally-arcade";
const [owner, repo] = (process.env.GITHUB_REPOSITORY ?? "Ally-Waste/arcade").split("/");

const api = async (method, path, body) => {
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  if (!res.ok || json.success === false)
    throw new Error(`${method} ${path} failed: ${JSON.stringify(json.errors ?? json)}`);
  return json.result;
};
const gh = (path) => JSON.parse(execSync(`gh api ${path}`, { encoding: "utf8" }));

const ownerId = gh(`orgs/${owner}`).id;
const repoId = gh(`repos/${owner}/${repo}`).id;

const scripts = await api("GET", "/workers/scripts");
const script = scripts.find((s) => s.id === worker);
if (!script) throw new Error(`Worker ${worker} not found. Run npx wrangler deploy first.`);

const connections = await api("GET", "/builds/repos/connections").catch(() => []);
let connection = connections.find?.((c) => String(c.repo_id) === String(repoId));
if (!connection)
  connection = await api("PUT", "/builds/repos/connections", {
    provider_type: "github",
    provider_account_id: String(ownerId),
    provider_account_name: owner,
    repo_id: String(repoId),
    repo_name: repo,
  });

const tokens = await api("GET", "/builds/tokens");
const buildToken = (Array.isArray(tokens) ? tokens[0] : tokens).build_token_uuid;

const existing = await api("GET", `/builds/triggers?external_script_id=${script.tag}`).catch(() => []);
const names = new Set((existing ?? []).map((t) => t.trigger_name));
const trigger = (trigger_name, deploy_command, branch_includes, branch_excludes) =>
  names.has(trigger_name)
    ? console.log(`trigger exists: ${trigger_name}`)
    : api("POST", "/builds/triggers", {
        external_script_id: script.tag,
        repo_connection_uuid: connection.repo_connection_uuid,
        build_token_uuid: buildToken,
        trigger_name,
        build_command: "npm ci && npm run build",
        deploy_command,
        root_directory: "/",
        branch_includes,
        branch_excludes,
        path_includes: ["*"],
        path_excludes: [],
      }).then((t) => console.log(`created trigger: ${trigger_name} (${t.trigger_uuid})`));

await trigger("Deploy production", "npx wrangler deploy", ["main"], []);
await trigger("Deploy preview branches", "npx wrangler preview", ["*"], ["main"]);
console.log(`Connected ${owner}/${repo} to Worker ${worker} (${script.tag}).`);
