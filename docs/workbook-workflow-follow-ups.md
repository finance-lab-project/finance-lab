# Workbook workflow follow-ups

Issue #115 uses the [workbook acceptance map](workbook-acceptance-map.md) (#78) and the existing dated investment ledger (#90). The account ledger now displays the latest recorded month-end value and credited income at or before the selected month, with that record's month. It separately totals dated operations within the selected month by original currency. Payouts are gross dividends, coupons and interest. Net cash includes fees and taxes, and net transfers show deposits less withdrawals before fees. An empty month has no movement rows. Recorded zero income remains visible.

## Synthetic acceptance

The [browser acceptance check](../src/test/browser/investment-ledger.test.cjs) enters these records through the demo UI.

- October closes at 240,000 RUB with 1,000 RUB credited income. November has no snapshot. December closes at 260,000 RUB with zero credited income. Opening November's ledger shows October's record, including its date. Opening December shows December's record and the explicit zero.
- In November, a 30 RUB transfer in, a 6 RUB coupon, 4 RUB of interest, a fund purchase of two units at 4 RUB plus a 2 RUB fee, and a 7 RUB withdrawal with a 1 RUB fee produce 22 RUB net cash movement, 10 RUB gross payouts and 23 RUB net transfers.
- A November equity dividend of 12.5 USD with a 0.5 USD fee and a separate 2.5 USD tax produce 9.5 USD net cash movement, 12.5 USD gross payouts and zero net transfers.
- With October's snapshot and November's dated movements, the ledger shows the missing-opening-cash message and omits calculated closing cash.
- An October 31 ledger interest entry of 1,000 RUB and a December 1 entry of 500 RUB stay outside November's totals. October shows 1,000 RUB of snapshot income alongside 1,000 RUB net cash movement, 1,000 RUB gross payouts and zero net transfers. December reports 500 RUB of cash movement and payouts.

- A December snapshot is excluded from the November ledger when no earlier snapshot exists. A November transfer of 30 RUB and interest of 10 RUB show 40 RUB of cash movement, 10 RUB of payouts and 30 RUB of transfers. No closing cash is inferred.

## Open follow-ups

| Follow-up | Remaining workflow and acceptance example |
| --- | --- |
| Record subscriptions and calculate annual commitments | Enter amount, cadence and active dates. A subscription of 300 RUB per month active for a full calendar year totals 3,600 RUB. Flag an incomplete schedule when required information is missing. |
| Convert original currency balances (#89) | Add dated RUB exchange rates and convert position and cash balances using the applicable valuation date. 5 USD at 90 RUB/USD plus 100 RUB totals 550 RUB. Keep original subtotals visible and withhold the consolidated RUB total whenever any required rate is missing. See the [currency acceptance example](workbook-acceptance-map.md#repeatable-acceptance-examples). |
| Track deposit principal and maturity | Record terms and funding separately from interest. Principals of 100 and 200 RUB and balances of 105 and 200 RUB produce 300 RUB principal and 305 RUB balance. Show 100 RUB due in June when only the first deposit matures then, and flag the unknown maturity of the second. |
| Value bonds and schedule coupons | Capture nominal value, clean price, accrued interest and payment dates. Two units at 1,000 RUB nominal, 95% clean price and 10 RUB accrued per unit give 1,900 RUB clean and 1,920 RUB dirty. A 30 RUB coupon per eligible unit gives 60 RUB due. Confirm day-count and entitlement rules privately. |
| Reconcile equity trade identifiers and holdings | Flag unknown and ambiguous identifiers, incomplete trades and duplicate imports before aggregating. See the [equity transaction example](workbook-acceptance-map.md#repeatable-acceptance-examples). Two units bought and one sold leave one unit. Exclude and flag a separate trade whose identifier matches two instruments. Add remaining cost and dated quotes. Before fees and sales, two units at 100 RUB and one at 130 RUB give 330 RUB cost and 110 RUB average. An eligible quote of 120 RUB gives 360 RUB value and a 30 RUB unrealized gain. A future-only quote leaves value unknown. Confirm disposal costing and price freshness rules. |
| Aggregate funds by group | Value fund units with dated quotes and aggregate remaining cost and value by group. A 60 RUB holding with 45 RUB cost and a 40 RUB holding with 35 RUB cost give 100 RUB value and 80 RUB cost. Flag incomplete groups. |
| Open and reconcile ledger balances | Capture a dated opening cash amount per currency and opening units and cost per holding. Confirm the transition date and which movements are already reflected in the opening amounts. Opening cash of 20 RUB plus 10 RUB payouts and 30 RUB funding less 10 RUB reinvestment gives 50 RUB. Require opening cash for a closing cash figure and historical opening holdings for complete position totals. Reconcile snapshot income to dated payouts where coverage is complete. |
| Verify the workbook's annual spending and income MAX rule | Pending private comparison. Identify the inputs and when MAX applies to annual spending and income, then capture the confirmed rule in synthetic acceptance examples. |
| Confirm workbook-only rules and routed gaps | Keep equity comparisons and one-off decision analysis pending private comparison. Annual plan and recorded averages are tracked by #80 and #81. FIRE projections, class mapping, portfolio risk, economic exposure and consolidated capital allocation are tracked by #116. The acceptance map records the remaining workbook conventions for these areas. |
