# Step 11 • 24 December 2026

Run the client build, then `USABILITY=true sh cloud/app/test.sh`. Local Chrome exercised keyboard skip navigation, rapid dialog close and reopen, focus return, real signup from a saved prediction without automatic submission, offline draft recovery and a keyboard chat submission. Controlled browser responses simulated a late pick (409), expired session (401), delayed AI and incoming balls. The score and chat remained usable during the AI request.

Passed layout checks at 320, 360, 390, 768, 1024 and 1440 CSS pixels, desktop body zoom at 200%, reduced-motion emulation, a navigation accessibility-tree check, and reading position during incoming play. Fixed the stale dialog close and zoom overflow found on initial runs. No manual screen-reader session or physical phone test. No cloud deployment.
