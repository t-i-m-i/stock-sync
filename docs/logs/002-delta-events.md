# 002 - Events carry a delta, not the new total

**Decision:** `StockChangedEvent` says `delta: -2`, not `stock: 38`.

**Why:** suppose the shop shows 40 and the warehouse shows 40. At the same moment the shop sells 2 and the warehouse receives 10.

- With totals: the shop publishes "38", the warehouse publishes "50". Each applies the other's number and they end at 50 and 38. Still different, and both sales and delivery are partly lost.
- With deltas: both apply both changes and end at 48.

**What it costs**

- The receiver must apply each event **exactly once**, since applying "+10" twice is wrong. That is why every event has an `eventId` and `processed_events` exists.
- Stock can't go below 0, so a delta is clamped (`MAX(0, ...)`) and the two sides can drift. The Sync inbox shows `asked` vs `applied` for these. A real system would add a periodic reconciliation, for example a nightly job that publishes the absolute totals and flags differences.
- If an event is lost for good (see the dual-write note in the README), the numbers stay different until reconciled.

**Alternative:** absolute totals plus a version number per product ("last writer wins"). Simpler to repair, but one of two simultaneous changes always loses.
