import { PGlite } from "@electric-sql/pglite";
const email = process.argv[2]?.trim().toLowerCase();
if (!email)
  throw Error(
    "Provide the registered account email while the service is stopped.",
  );
const db = await PGlite.create(process.env.DB_PATH || "./data");
try {
  const result = await db.query(
    "update users set role='admin' where email=$1 returning id",
    [email],
  );
  if (!result.rows.length) throw Error("Account not found");
  console.log("Admin provisioned");
} finally {
  await db.close();
}
