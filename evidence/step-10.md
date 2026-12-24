# Step 10 • 24 December 2026

Krik AI uses a restricted question grammar. The model checks the proposed statistic and scope. If it returns unknown for an exact supported pattern, the server uses that pattern and reports matchedBy=pattern. This covered a missed runs-needed question. Unsupported inputs never reach the model. Figures and names come from D1 at the sequence captured before inference. Model outages return a retryable error.

Local checks passed 12 question cases, blank input, a simulated score change during inference, Chrome at 390 and 1440 pixels and scorecard navigation. The 16 unit tests include ties, missing deliveries, no-balls, false premises and override attempts. Run ASK=true sh cloud/app/test.sh after building. Cloud integration and daily usage remain unverified.
