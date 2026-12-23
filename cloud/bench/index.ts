import { DurableObject } from "cloudflare:workers";
import { hashPassword } from "../app/password.ts";
type Env = { HASH: DurableObjectNamespace<HashBench>; RUN_ID: string };
export class HashBench extends DurableObject<Env> {
  async fetch() {
    const count = (await this.ctx.storage.get<number>("count")) ?? 0;
    if (count >= 5) return new Response(null, { status: 429 });
    await this.ctx.storage.put("count", count + 1);
    const digest = hashPassword(crypto.randomUUID());
    console.log(JSON.stringify({ sample: count + 1, event: "argon2id" }));
    return Response.json({ sample: count + 1, ok: digest.length > 90 });
  }
}
export default {
  fetch(request: Request, env: Env) {
    if (
      !env.RUN_ID ||
      request.method !== "POST" ||
      request.headers.get("X-Run") !== env.RUN_ID
    )
      return new Response(null, { status: 404 });
    return env.HASH.getByName("instrumented").fetch("https://internal.test/");
  },
};
