# Submission checks · 26 December 2026 IST

| Check | Observed result |
| --- | --- |
| [GitHub repository](https://github.com/jayanth3110/krikbuzz-live) | Public, created 25 Dec at 15:19 IST. The supplied brief opened 21 Dec. The earliest local commit is dated 22 Dec. |
| [Public app](https://krikbuzz-live.krikbuzz-cloud.workers.dev/) | Chrome in two fresh, nonpersistent contexts with no prior cookies or login. Both loaded a score and two consecutive WebSocket deliveries. Mobile at 390 px received 69679–69680. Desktop at 1440 px received 69682–69683. |
| Account flow | Mobile fan registration, sign-out, login and second sign-out passed with a disposable address. |
| Public API | Health returned OK. Match listing, ordered history after 69723, leaderboard and two Ask requests returned 200. Top scorer returned a recorded statistic. A winner prediction was refused. Guest chat, prediction and simulation requests returned 401. |
| Local test accounts | On an isolated migrated and seeded database, both generated accounts logged in. Fan simulation returned 403 and admin simulation returned 200. A second run skipped both existing logins. |
| Verification | Production build, 16 unit tests and the separate settlement checks passed using the installed dependencies. |
| Local restart and replay | The isolated Worker suite passed. Restart preserved all 69 stored deliveries, then advanced to 72. Chrome disconnected at 73 and caught up through 75. |

The [release report](step-12.md) contains the broader 23-request suite, WebSocket load run, disconnect test and independent 24-hour probe. The submission checks did not repeat the load run or manually advance the public game.
