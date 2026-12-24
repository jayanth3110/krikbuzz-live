import { readFileSync, writeFileSync } from "node:fs";
const config = JSON.parse(readFileSync("wrangler.json", "utf8"));
const id = process.env.D1_DATABASE_ID;
if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id ?? ""))
  throw Error("Set D1_DATABASE_ID for the live database");
config.d1_databases[0].database_id = id;
config.ai = { binding: "AI" };
config.workers_dev = true;
writeFileSync("wrangler.remote.json", JSON.stringify(config, null, 2));
