# Foundation checks • 23 December 2026

Local app tests passed with a fresh D1 database and both migrations. The browser displayed India 48/2 at 3.2 overs. No horizontal overflow was detected at 360, 390, 768 and 1440 px. HTTP history and WebSocket replay matched balls 48–50 before and after restarting Wrangler. The snapshot matched the last stored score.

The public check below covers the [probe](cloud-feasibility.md) at the same URL used before and after its Step 01 redeployment. The app remains local. The Mac was online. A check from another device while the Mac is offline is outstanding. Zero connected sockets does not establish that the Mac is offline.

```
2026-12-23T10:03:18.992Z https://krikbuzz-probe.krikbuzz-cloud.workers.dev HTTPS 200 {
  seq: 682,
  connected: 0,
  maxGap: 2759,
  late: 0,
  firstHour: 'running',
  cadence: 'running'
}
WSS 101 and replay through 682
```
