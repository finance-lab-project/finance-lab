# Synthetic opening-balance explanation

Run the comparison from the repository root with Node.js.

```sh
node prototypes/financial-explanation/compare.cjs complete
node prototypes/financial-explanation/compare.cjs missing-observation
node --test src/test/browser/financial-explanation.test.cjs
```

The direct caller invokes the fixture reader in process. The MCP client starts a separate stdio server, initializes the session, discovers its single tool and invokes `read_opening_balance` over JSON-RPC. The tool invokes the same fixture reader. The operation accepts one scenario and returns only its synthetic source reference, currency and three inputs. Both callers pass the returned data to the same offline reference formatter. [MCP tools specification](https://modelcontextprotocol.io/specification/2025-06-18/server/tools)

## Offline observations

| Scenario | Figures received by each caller | Verified explanation on both paths |
| --- | --- | --- |
| Complete | −50,000 RUB recorded net movement, 100,000 RUB observed balance, 5,000 RUB subsequent expense | 100,000 − (−50,000) = 150,000 RUB implied opening balance. 100,000 − 5,000 = 95,000 RUB after the expense. |
| Missing observation | −50,000 RUB recorded net movement, null observed balance, 5,000 RUB subsequent expense | Identifies the missing observed balance and leaves the opening balance and balance after the expense unknown. |

The fixture uses the figures reproduced in Issue #117 and cites the Issue #79 opening-balance example in both explanations. [Issue #79](https://github.com/finance-lab-project/finance-lab/issues/79)

| Path | Fixture reads per scenario | MCP tool calls per scenario | Model calls per scenario | Model usage | Subscription price per call |
| --- | ---: | ---: | ---: | --- | --- |
| Direct | 1 | 0 | 0 | Unavailable | Unavailable |
| MCP | 1 | 1 | 0 | Unavailable | Unavailable |

The fixture reader counts successful reads where they occur. The MCP server reports its process-local read count in response metadata and the client counts each outgoing `tools/call`, including rejected calls. Initialization and discovery are protocol exchanges. The acceptance test checks that discovery exposes only `read_opening_balance` and that a rejected write call does not read the fixture. These counts describe offline execution. No model cost estimate was made.

## Model-backed verification

This workspace did not expose a verified signed-in subscription runner. All four model-backed cases remain pending.

| Scenario | Path | Answer accuracy | Observed model calls | Observed tool calls | Model usage | Subscription price per call |
| --- | --- | --- | --- | --- | --- | --- |
| Complete | Direct | Pending | Unmeasured | Unmeasured | Unmeasured | Unavailable |
| Complete | MCP | Pending | Unmeasured | Unmeasured | Unmeasured | Unavailable |
| Missing observation | Direct | Pending | Unmeasured | Unmeasured | Unmeasured | Unavailable |
| Missing observation | MCP | Pending | Unmeasured | Unmeasured | Unmeasured | Unavailable |

For a subscription-backed run, use separate conversations for each scenario and path. Give the direct conversation the `direct.figures` JSON printed by the comparison. For the MCP conversation, configure the subscription client to launch `mcp-server.cjs` over stdio and have it call `read_opening_balance` with the same scenario. Ask each conversation to explain the implied opening balance and the balance after the expense, cite the fixture and figures, and identify any missing input. Record the answers against the table above along with visible model calls, tool calls and usage. Record hidden metrics and per-call pricing as unavailable.

### Run the live comparison

On a Mac with the signed-in CLI and Node.js, run the following from the checkout for PR #152.

```sh
python3 prototypes/financial-explanation/verify-live.py
```

Each case checks the included subscription allowance before starting a separate temporary conversation. The direct prompt receives the fixture reader's figures. The MCP prompt receives the scenario name and obtains the figures through the local read-only tool. Each completed case prints one JSON record containing the answer, completed turns, tool calls and CLI-reported token usage. Compare the answers with the two expected outcomes above. The CLI does not expose a per-request price or an underlying model request count. To repeat just one case, pass, for example, `--scenario missing-observation --path mcp`.
