# Finance Lab contributor instructions

Read the [shared Finance Lab instructions](.github/copilot-instructions.md) together with this file. The shared profiles and skills in this checkout are pinned in [the governance revision](.github/finance-lab-agents.rev).

This repository holds the active legacy application, its historical financial examples and the original sprint selector during the [repository cutover](https://github.com/finance-lab-project/backend/issues/5). Follow the canonical issue and its acceptance criteria. For the December 5–12 sprint use the [sprint ledger](https://github.com/finance-lab-project/finance-lab/issues/243) for scope and [queue ownership](https://github.com/finance-lab-project/finance-lab/issues/245) for assignment. The [December 5 operator handoff](https://github.com/finance-lab-project/backend/issues/2) tracks historical release acceptance. Product changes go through protected `main` and its required `verify` check.

GitHub Actions records scheduled claims. The coordinator records owner-authorized independent repository assignments on GitHub. Use one owner, branch and PR for each handoff. Preserve the pickup switch, approved handoff, dependency order and sprint dates. Record the merge SHA and release the accepted handoff once in the sprint ledger. The operator owns deployment through the release process.
