# Local verification · 22 Dec 2026

On this Mac, 50 WebSockets observed every sequence from 8 through 247 in a ten-minute run. Each received all 240 deliveries. Measured from server event creation before the database write to client receipt on the same clock, p95 was 8 ms and maximum 17 ms. Maximum creation interval was 2,507 ms. See [output](load.txt). The load run used the initial local service on port 3099. The public internet and a production deployment were not measured.

Ten additional clients replayed 80 prior deliveries and received two live events each in HTTP history order. Browser checks used Chrome at widths 360, 390, 768 and 1440, including offline reload, Ask, registration, chat, prediction and scroll behavior. One temporary instance timed out during initial startup. A repeat with additional startup time passed. [Mobile](mobile.png) and [desktop](desktop.png) are actual local screenshots.

Five unit tests, local HTTP contract checks, restart persistence, admin simulation and an eight-way duplicate prediction race passed. Test scripts are under tests/. No external hosting, Gemini billing, real user signups or paid services were used.
