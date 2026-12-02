# Finance Lab design review

[Open the editable Figma design](https://www.figma.com/design/ZHvLuktJB1zq8ywlETlnIt/?node-id=2-32) or select a screen below to view it directly on GitHub. All screens use the Russian March 2027 demo and synthetic data.

| Workspace | Desktop · 1440 px | Phone · 390 px |
| --- | --- | --- |
| Budget | [Desktop design](budget/desktop.svg) | [Phone design](budget/phone.svg) |
| Investments | [Desktop design](investments/desktop.svg) | [Phone design](investments/phone.svg) |
| FIRE | [Desktop design](fire/desktop.svg) | [Phone design](fire/phone.svg) |

![Budget desktop design showing monthly spending, income allocation and spending by category](budget/desktop.svg)

The phone Budget design includes the content below the first viewport. To try the navigation and language switch, download [prototype.html](prototype.html) and open it in a browser.

## Original Budget screen

The FIN-38 audit captured the application before the redesign at commit [86b5599](https://github.com/finance-lab-project/finance-lab/commit/86b559990c5669199af174e16dcbf485e6b60d7b). These are the original browser captures at 1440 × 900 and 390 × 844. The approved revision 2 annotations are included as a standalone HTML file.

[Original desktop](baseline/desktop.png) · [Original phone](baseline/phone.png) · [Downloadable annotated audit](baseline/budget-audit-r2.html) · [Audit issue](https://github.com/finance-lab-project/finance-lab/issues/207)

## Editing and handoff

Download the [native Figma file](source/finance-lab-workspaces.fig) and import it into Figma to reopen this exact revision with its editable layers and components.

Figma contains six frames with editable text, charts, tables, and shared header and period components. The GitHub SVGs preserve text and vector shapes. The same [frame definitions](source/workspaces.mjs) build the Figma frames and the repository previews. Font metrics can vary between viewers.

To regenerate the GitHub SVGs after changing the frame definitions, run `node source/render.cjs` from this folder. The renderer uses Node.js built-ins. The interactive prototype records the application at [b61a7cb](https://github.com/finance-lab-project/finance-lab/commit/b61a7cb327de8cd2466b56bcb920e503b191ccc9).

For a new design revision, commit its desktop and phone previews and editable source, then link the GitHub revision and the corresponding Figma frames on the Paperclip task. Figma edits and Git commits are synchronized explicitly.
