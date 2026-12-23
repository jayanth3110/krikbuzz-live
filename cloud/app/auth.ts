import { DurableObject } from "cloudflare:workers";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { sign, verify } from "hono/jwt";
import { hashPassword, passwordMatches } from "./password.ts";

type Account = {
  id: number;
  email: string;
  name: string;
  role: "admin" | "fan";
};
type Bindings = {
  DB: D1Database;
  SESSION_KEY: string;
  AUTH: DurableObjectNamespace<Identity>;
};
const issuer = "krikbuzz-live";
const fail = (error: string, status: number) =>
  Response.json({ error }, { status });
const fields = "id,email,name,role";
export class Identity extends DurableObject<Bindings> {
  async fetch(request: Request) {
    const signup = new URL(request.url).pathname.endsWith("/signup");
    const body = await request
      .json<Record<string, unknown>>()
      .catch(() => null);
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      Object.keys(body).some(
        (k) =>
          !(
            signup ? ["name", "email", "password"] : ["email", "password"]
          ).includes(k),
      )
    )
      return fail("Invalid account fields", 400);
    const email =
      typeof body.email === "string" ? body.email.toLowerCase().trim() : "";
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const password = body.password;
    if (
      email.length > 254 ||
      !/^\S+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.split("@").length !== 2 ||
      typeof password !== "string" ||
      password.length < 8 ||
      password.length > 256 ||
      (signup && (!name || name.length > 40 || /[\p{Cc}]/u.test(name)))
    )
      return fail(
        "Check the email, display name and password (8–256 characters).",
        400,
      );
    const db = this.env.DB;
    let user: Account;
    if (signup) {
      const row = await db
        .prepare(
          "INSERT INTO users(email,name,digest,created_ms) VALUES(?,?,?,?) ON CONFLICT(email) DO NOTHING RETURNING " +
            fields,
        )
        .bind(email, name, hashPassword(password), Date.now())
        .first<Account>();
      if (!row) return fail("Email already registered", 409);
      user = row;
    } else {
      const row = await db
        .prepare("SELECT " + fields + ",digest FROM users WHERE email=?")
        .bind(email)
        .first<Account & { digest: string }>();
      // Do the same expensive work for an unknown address.
      if (!row) {
        hashPassword(password);
        return fail("Incorrect email or password", 401);
      }
      const { digest, ...publicUser } = row;
      if (!passwordMatches(password, digest))
        return fail("Incorrect email or password", 401);
      user = publicUser;
    }
    const iat = Math.floor(Date.now() / 1000);
    const token = await sign(
      {
        sub: String(user.id),
        iss: issuer,
        iat,
        exp: iat + 3600,
        jti: crypto.randomUUID(),
      },
      this.env.SESSION_KEY,
      "HS256",
    );
    return Response.json(
      { token, user },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
}
export const identity = new Hono<{ Bindings: Bindings }>();
identity.use(
  "*",
  bodyLimit({ maxSize: 4096, onError: () => fail("Request too large", 413) }),
);
for (const path of ["/login", "/signup"]) {
  identity.post(path, async (c) => {
    if (!c.env.SESSION_KEY || c.env.SESSION_KEY.length < 32)
      return fail("Authentication unavailable", 503);
    if (c.req.header("content-type")?.split(";")[0] !== "application/json")
      return fail("JSON required", 400);
    const body = await c.req.text();
    return c.env.AUTH.getByName("accounts").fetch(
      new Request(c.req.url, { method: "POST", body }),
    );
  });
}
export async function currentUser(env: Bindings, header?: string) {
  const token = header?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (
    !token ||
    token.length > 2048 ||
    !env.SESSION_KEY ||
    env.SESSION_KEY.length < 32
  )
    return null;
  const claims = await verify(token, env.SESSION_KEY, {
    alg: "HS256",
    iss: issuer,
  }).catch(() => null);
  if (
    !claims ||
    typeof claims.exp !== "number" ||
    claims.exp <= Date.now() / 1000 ||
    typeof claims.sub !== "string" ||
    !/^\d+$/.test(claims.sub)
  )
    return null;
  return env.DB.prepare("SELECT " + fields + " FROM users WHERE id=?")
    .bind(claims.sub)
    .first<Account>();
}
