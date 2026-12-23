# Step 03 • 23 December 2026

The local Worker suite passed mobile signup, logout, desktop login and reload to guest. API checks passed normalized duplicate email, wrong password, unique salts, invalid and expired tokens, attempted admin signup, guest and fan denial, private promotion, one committed delivery at seq 51, and immediate demotion using the same token. No actual owner account was created.

The isolated Free benchmark used synthetic random strings with @noble/hashes Argon2id, 19 MiB, two iterations and parallelism one. These settings follow the [OWASP recommendation](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). The first five requests measured only the forwarding Worker. After adding object logging, five Durable Object events reported CPU times of 636, 529, 550, 531 and 524 ms. Median 531 ms. The benchmark measured the hash operation with a counter write, excluding the full login flow. The stored digest encoding subsequently changed from hex to PHC base64 with identical hashing parameters.

Keep this work outside the [10 ms Free HTTP Worker budget](https://developers.cloudflare.com/workers/platform/limits/) and separate from the match coordinator. The [Durable Object CPU limit](https://developers.cloudflare.com/durable-objects/platform/limits/) accommodates these samples. One auth object can queue concurrent sign-ins. Public capacity and daily quota headroom remain unverified.

The temporary krikbuzz-hash-check-03 Worker was removed. Wrangler reported a KV permission error during cleanup, then the versions API confirmed Worker absence with code 10007. The benchmark used no KV namespace. No paid configuration or application deployment was performed.
