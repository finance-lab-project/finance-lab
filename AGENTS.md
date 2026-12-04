# Finance Lab contributor instructions

Read the [shared Finance Lab instructions](.github/copilot-instructions.md) together with this file. The shared profiles and skills in this checkout are pinned in [the governance revision](.github/finance-lab-agents.rev).

This repository holds the active legacy application, its historical financial examples and the original sprint selector during the [repository cutover](https://github.com/finance-lab-project/backend/issues/5). Follow the canonical issue and its acceptance criteria. For the December 5–12 sprint use the [sprint ledger](https://github.com/finance-lab-project/finance-lab/issues/243) for scope and [queue ownership](https://github.com/finance-lab-project/finance-lab/issues/245) for assignment. [Release #118](https://github.com/finance-lab-project/finance-lab/issues/118) owns the December 5 release in this repository. Product changes go through protected `main` and its required `verify` check.

GitHub Actions claims one ready sprint handoff for Codex with `codex:claimed`. The hosted worker resumes that issue on one branch and opens one PR. Preserve the pickup switch, approved handoff, dependency order and sprint dates. Record the merge SHA and release the accepted handoff once in the sprint ledger. The operator owns deployment through the release process.
