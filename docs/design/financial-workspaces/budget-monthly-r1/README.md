# FIN-78 · Monthly Budget · r1
Editable proposal, synthetic only. Reference: eb28a0c44d432afc747a83f6e9a088bd0e301f2f; read source/workspaces.mjs and README through GitHub. Preserves its green palette, light surfaces and separate category panels. New directory preserves all earlier revisions. Branch design/financial-workspaces, existing draft PR #232; no competing PR.

## Decision
Strongest emphasis belongs to «Доступно с переносом»: dark panel, white bold 34px desktop / 30px phone amount, explicit label and equation. Remainder is separate at 23px / 16px. This is a design decision for “how much can I still spend”, not an observed gaze or user behavior claim.
Reading order and DOM order: План → Потрачено → Остаток месяца → Перенос на 1 марта → Доступно с переносом. Plan never includes carryover.
Main scenario ru-RU/RUB, 15 March 2027. Groceries 24000 / 6000 / 18000 / −2000 / 16000. Travel 8000 / 0 / 8000 / +5000 / 13000. Carryover is a supplied synthetic input from completed history before 2027-03-01; March excluded, not a bank balance. No overall budget total.
Phone uses vertically stacked categories with five labeled fields, no wide table. Vertical scroll is permitted. No category editing, writes, other modules or month switching.

## Reproduce and exact version
Run `node docs/design/financial-workspaces/budget-monthly-r1/render.mjs` (Node built-ins only).
- render.mjs: editable fixture, layout, HTML, SVG generation and arithmetic checks.
- desktop.svg: editable text/vector 1440×900.
- phone.svg: editable text/vector 390×844.
- budget.html: responsive standalone review prototype; separate current-demo state below main comparison.
- checks.json: actual arithmetic results.
- source-manifest.json: SHA-256 file identities.
The full source commit is supplied on FIN-78 and FIN-39 after publishing; use commit-pinned URLs, never branch-head as exact version.
SVG is a fixed editable design, HTML is the responsive interpretation. Font metrics and wrapping require Linux evidence review; they are not yet claimed identical pixel renders.

## Expert protocol — source inspection, not participant session
Question on both 1440×900 desktop and 390×844 phone: “Посмотрите март. Сколько запланировано и уже потрачено на продукты? Сколько осталось за март и сколько ещё доступно с учётом прошлых месяцев? Покажите числа и объясните различие.”
Expert inspected generated text, SVG coordinates and DOM/CSS. No participant, no response time, no observed touch/keyboard session; prompts/hints given: none (not applicable to source inspection).
| Device | Fields pointed to in source | Explanation | Source result |
|---|---|---|---|
| Desktop | Продукты: План 24000, Потрачено 6000, Остаток 18000, Перенос −2000, Доступно 16000 | 24000−6000=18000; 18000−2000=16000; prior deficit reduces availability | PASS |
| Phone | Same five fields in stacked card, availability below carryover | Same equation; monthly remainder stays separate | PASS |
| Desktop | Путешествия: остаток 8000, перенос +5000, доступно 13000 | Positive history increases available by 5000 | PASS |
| Phone | Same travel fields in second stacked card | Vertical comparison, same meaning | PASS |
| Both, separate HTML demo section | 18000,16500,1500; “Нет данных о переносе”; “Неизвестно” | Missing history prevents calculating availability; not zero | PASS source; rendered state NOT RUN |

## Criterion verdicts
1. Same scenario/dimensions/reproducible editable source: PASS source. Linux PNG/manifest and visual validation NOT RUN.
2. Five labels, reading order, formulas: PASS source inspection.
3. Strongest availability emphasis: PASS specified in both SVGs and CSS; user attention not measured.
4. Correct comparison: PASS arithmetic/text. No clipping, overlap, horizontal overflow at target sizes: NOT RUN pending Linux capture.
5. Separate demo missing-data state: PASS source; 1500 is remainder only. Known zero displays 0 ₽.
6. Editable source + SVG prepared; publication receipt and exact commit linked on card. Figma sync NOT RUN: Composio connected, Figma authorization required at supplied provider link. Pencil not available in runner. PNG evidence incomplete.
7. Expert protocol recorded above. Participant session not performed or claimed.

## Edge cases actually executed
checks.json: 8 PASS cases: carry 0 → 18000; +2000 → 20000; −2000 → 16000; unknown → unknown; spent 25000 → remainder −1000, available −3000; known spent 0 → 24000/22000; unknown spent → both derived unknown; current demo → 1500/unknown. No clamping to zero.
Minus sign and explicit formula convey deficit without color. Both carryover signs use identical colors.
Month isolation: static March fixture, no month navigation. For later implementation, carryover key must match selected month; another month must not reuse March history. No dynamic month behavior is claimed tested.
Totals: absent; category availability explicitly distinct from account balance.
English semantic review: Plan / Spent / Monthly remainder / Carryover on March 1 / Available including carryover. This slice is ru-RU; English layout is not implemented or claimed tested.
Keyboard/touch: read-only values, no editable controls. Only HTML anchor has 44px minimum height and 3px focus-visible outline. Actual keyboard and touch checks NOT RUN.
Contrast calculation is not a substitute for visual review.

## Pending Coordinator stage
Request internal DevOps Linux Actions “Redesign Budget preview” per PR #231. Existing workflow renders the application demo, so DevOps must confirm capture of this standalone budget.html, not substitute unchanged app demo evidence. Required source commit is the publication commit linked on the cards.
Return desktop.png, phone.png, offline budget.html, manifest (source SHA, viewport, artifact hashes, Actions run) to FIN-78. Designer must open both PNGs, attach all four files and record request→receipt duration. No Mac browser was used. This preview does not replace post-APPROVE final DevOps CI.
After preview and any corrections: Coordinator → Developer reproducible artifact → independent configured Reviewer 1b619aa4-32fe-41bc-b016-8d825c54eb4e → final DevOps CI. Parent FIN-39 remains open, GitHub #208 closure not claimed. Production decision remains with owner/operator.

## Sources
- Analyst criteria /FIN/issues/FIN-39#comment-819a78fb-de2d-403c-89cf-cf0c846e469b
- Reference https://github.com/finance-lab-project/finance-lab/tree/eb28a0c44d432afc747a83f6e9a088bd0e301f2f/docs/design/financial-workspaces
- Existing draft https://github.com/finance-lab-project/finance-lab/pull/232
- Figma reference https://www.figma.com/design/ZHvLuktJB1zq8ywlETlnIt/?node-id=2-32 (r1 synchronization not verified)
- Sprint source github:finance-lab-project/finance-lab:issue:208

