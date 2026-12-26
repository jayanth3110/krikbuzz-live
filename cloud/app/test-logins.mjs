// Optional local demo accounts. No live requests, shared passwords or role updates.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { hashPassword } from "./password.ts";

const cwd = import.meta.dirname;
const config = JSON.parse(readFileSync(cwd + "/wrangler.json", "utf8"));
if (config.d1_databases[0].database_id !== "local-only")
  throw Error("Use the checked-in local configuration.");

for (const role of ["fan", "admin"]) {
  const email = role + "@example.invalid";
  const password = crypto.randomUUID();
  // All values are fixed literals or local UUID / base64 output. Ignore conflicts
  // with an existing address or the one-admin index. Never change an existing user.
  const sql = `INSERT INTO users (email,name,digest,created_ms,role)
    VALUES ('${email}','Local ${role}','${hashPassword(password)}',${Date.now()},'${role}')
    ON CONFLICT DO NOTHING RETURNING id`;
  const result = execFileSync(
    "../node_modules/.bin/wrangler",
    [
      "d1",
      "execute",
      "krikbuzz-live",
      "--local",
      "--config",
      "wrangler.json",
      "--persist-to",
      ".wrangler/state",
      "--command",
      sql,
      "--json",
    ],
    { cwd, encoding: "utf8" },
  );
  if (JSON.parse(result)[0].results.length) console.log(email, password);
  else console.log("Skipped existing address or role:", email);
}
