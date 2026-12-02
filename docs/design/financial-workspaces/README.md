# Finance Lab design review

[Open the editable Figma design](https://www.figma.com/design/ZHvLuktJB1zq8ywlETlnIt/?node-id=2-32) or select a screen below to view it directly on GitHub. [Open the main components](https://www.figma.com/design/ZHvLuktJB1zq8ywlETlnIt/?node-id=9-9546). The March 2027 demo uses synthetic data and opens in Russian.

| Workspace | Desktop · 1440 px | Phone · 390 px |
| --- | --- | --- |
| Budget | [Desktop design](budget/desktop.svg) | [Phone design](budget/phone.svg) |
| Investments | [Desktop design](investments/desktop.svg) | [Phone design](investments/phone.svg) |
| FIRE | [Desktop design](fire/desktop.svg) | [Phone design](fire/phone.svg) |

![Budget desktop design showing monthly spending, income allocation and spending by category](budget/desktop.svg)

Try the [desktop prototype](https://www.figma.com/proto/ZHvLuktJB1zq8ywlETlnIt/?node-id=2-32&starting-point-node-id=2%3A32) or the [phone prototype](https://www.figma.com/proto/ZHvLuktJB1zq8ywlETlnIt/?node-id=2-120&starting-point-node-id=2%3A120). The header shows **EN** on the left and **RU** on the right. The flag, thumb position and bold label identify the current language. Click or tap once to switch. Switching keeps the same workspace and device layout. Navigation between Budget, Investments and FIRE preserves the active language. The [offline HTML prototype](prototype.html) also supports switching with the keyboard.

## Original Budget screen

The FIN-38 audit captured the application before the redesign at commit [86b5599](https://github.com/finance-lab-project/finance-lab/commit/86b559990c5669199af174e16dcbf485e6b60d7b). These are the original browser captures at 1440 × 900 and 390 × 844. The approved revision 2 annotations are included as a standalone HTML file.

[Original desktop](baseline/desktop.png) · [Original phone](baseline/phone.png) · [Downloadable annotated audit](baseline/budget-audit-r2.html) · [Audit issue](https://github.com/finance-lab-project/finance-lab/issues/207)

## Editing and handoff

Download the [native Figma file](source/finance-lab-workspaces.fig) and import it into Figma to reopen this exact revision with its editable layers and components.

The native file is the editable source for this revision. Its **Components** page holds the main components for navigation, icons, headings, overview cards, charts, tables, metric rows, card surfaces, the header, period selector and [Language switch](https://www.figma.com/design/ZHvLuktJB1zq8ywlETlnIt/?node-id=13-11714). The original six Russian frames retain their links. Each has a matching English frame with localized text overrides and instances of the same components. Both header sizes use the same 120 × 48 language control with a 60 × 32 flag track. The phone header uses short sign-in text to keep both actions on one row. When wiring a new screen, set its switch instance to navigate to the matching frame in the other language.

To change every white card, open [Card surface](https://www.figma.com/design/ZHvLuktJB1zq8ywlETlnIt/?node-id=9-10298) and edit its corner radius, fill or border. White cards in both languages inherit it. The separate Overview surface controls the dark cards. To change a single amount or label, select its instance and edit its text property. You can also insert components from the local Assets panel.

The six repository SVGs are Russian visual references. The [original frame definitions](source/workspaces.mjs) and dependency-free renderer describe the pre-component layout. Run `node source/render.cjs` from this folder to regenerate those references. Edits to the native file are recorded by committing a new Figma export. The HTML prototype is based on the application at [b61a7cb](https://github.com/finance-lab-project/finance-lab/commit/b61a7cb327de8cd2466b56bcb920e503b191ccc9).

For a new design revision, commit its desktop and phone previews and editable source, then link the GitHub revision and the corresponding Figma frames on the Paperclip task. Figma edits and Git commits are synchronized explicitly.
