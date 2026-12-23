# Step 05 • 23 December 2026

Local Wrangler, synthetic D1 data and Chrome. The 50-client run measured 12 consecutive live balls per viewer before deliberately disconnecting ten viewers. Times are local ball creation to client receipt on the same clock. All ten recovered sequences 64–75 and continued live. The game-boundary and empty-history checks used additional sockets. Restart resumed from 76. Chrome's offline mode was tested separately with the Mac online.

All 14 unit tests passed, including a forced commit during replay, recovery from a saved socket cursor, slow-client isolation, gaps and queue overflow. The recovery race was simulated in a unit test. Public ten-minute acceptance remains pending. No public deployment or probe changes.

```
50 clients 600 live receipts, p95/max ms 13 13
10 reconnects after 30s 63 75 loop and empty replay passed
Restart replay 76 78 live 79
Mobile signup, logout, desktop login and memory-only session passed
Chrome preview passed at 360, 390, 768 and 1440px
Restarting local Worker
Health, snapshot, sequence 1–50, HTTP and socket replay passed
Signup, salts, duplicate, login, expiry, guest, fan, private owner promotion, committed delivery and demotion passed
Concurrent admin writes [ 52, 53 ]
Rebuilt 70 balls including game transition. Idle intervals 17 min/max ms 2500 2503 settlement void
Restart preserved 70 balls and advanced to 72
Chrome went offline at 73 resumed through 75 and refreshed extras
Result and pending commentary verified { outcome: 'IND', final_seq: 55, missing: 0 }
```
