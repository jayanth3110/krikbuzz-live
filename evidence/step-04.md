# Step 04 • 23 December 2026

Ten local Vitest tests passed. A seeded sequence of 1,000 deliveries matched independent totals for runs, wickets, legal balls, innings, target and termination. Specific cases cover last-ball ties, early chases, extras, strike changes, stale timers and zero denominators.

Local Wrangler used a disposable D1 database. The first 50 balls came from Design C. Two simultaneous admin requests committed consecutive balls. One of two identical predictions was accepted and the other received HTTP 409. During the idle segment there were no spectators or manual calls. The restart check compared the entire saved prefix. Timing applies to normal play and the game transition, excluding manual advances and the deliberate stop.

Final local run

```
Mobile signup, logout, desktop login and memory-only session passed
Chrome preview passed at 360, 390, 768 and 1440px
Restarting local Worker
Health, snapshot, sequence 1–50, HTTP and socket replay passed
Signup, salts, duplicate, login, expiry, guest, fan, private owner promotion, committed delivery and demotion passed
Concurrent admin writes [ 52, 53 ]
Rebuilt 69 balls including game transition. Idle intervals 16 min/max ms 2501 2504 settlement 11+
Restart preserved 69 balls and advanced to 72
Result and pending commentary verified { outcome: 'IND', final_seq: 63, missing: 0 }
```

The application has not been deployed. The separate Cloudflare timing experiment continues on its original revision.
