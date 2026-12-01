const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { resolve } = require('node:path');
const { test } = require('node:test');
const { compare, readViaMcp, withMcpSession } = require('../../../prototypes/financial-explanation/compare.cjs');

test('live verifier shows help with no account environment', () => {
    const verifier = resolve(__dirname, '../../../prototypes/financial-explanation/verify-live.py');
    const help = execFileSync('python3', [verifier, '--help'], {
        encoding: 'utf8',
        env: { PATH: process.env.PATH },
        timeout: 5000
    });
    assert.match(help, /--scenario \{complete,missing-observation\}/);
    assert.match(help, /--path \{direct,mcp\}/);
});

for (const scenario of ['complete', 'missing-observation']) {
    test(`direct and MCP explanations use the same synthetic figures for ${scenario}`, async () => {
        const result = await compare(scenario);
        const missing = scenario === 'missing-observation';
        for (const path of [result.direct, result.mcp]) {
            assert.deepEqual(path.figures, {
                fixture: 'Issue #79 synthetic opening-balance example',
                currency: 'RUB',
                recordedNetMovement: -50000,
                observedBalance: missing ? null : 100000,
                subsequentExpense: 5000
            });
            assert.equal(path.explanation.openingBalance, missing ? null : 150000);
            assert.equal(path.explanation.balanceAfterExpense, missing ? null : 95000);
            assert.match(path.explanation.text, /Issue #79.*-50,000 RUB.*5,000 RUB/);
            if (missing) {
                assert.match(path.explanation.text, /observed balance is missing/);
                assert.match(path.explanation.text, /opening balance and balance after the expense are unknown/);
                assert.doesNotMatch(path.explanation.text, /100,000|150,000|95,000/);
            } else {
                assert.match(path.explanation.text, /100,000 RUB − \(-50,000 RUB\) = 150,000 RUB/);
                assert.match(path.explanation.text, /100,000 RUB − 5,000 RUB = 95,000 RUB/);
            }
            assert.equal(path.reads, 1);
            assert.equal(path.modelCalls, 0);
        }
        assert.deepEqual(result.direct.explanation, result.mcp.explanation);
        assert.equal(result.measurement, 'offline');
        assert.equal(result.direct.toolCalls, 0);
        assert.equal(result.mcp.toolCalls, 1);
        assert.equal(result.modelUsage, 'unavailable');
        assert.equal(result.subscriptionPricePerCall, 'unavailable');
    });
}

test('MCP rejects requests outside the synthetic scenarios', async () => {
    await assert.rejects(readViaMcp('private-account'), /Expected the synthetic read tool and a scenario/);
});

test('MCP discovers only the synthetic read tool and rejects an unlisted write', async () => {
    const { toolCalls } = await withMcpSession(async request => {
        const { tools } = await request('tools/list');
        assert.deepEqual(tools.map(({ name }) => name), ['read_opening_balance']);
        assert.equal(tools[0].annotations.readOnlyHint, true);

        const args = { scenario: 'complete' };
        await assert.rejects(
            request('tools/call', { name: 'write_opening_balance', arguments: args }),
            /Expected the synthetic read tool and a scenario/
        );
        const read = await request('tools/call', { name: 'read_opening_balance', arguments: args });
        assert.equal(read._meta['finance-lab/fixtureReads'], 1);
    });
    assert.equal(toolCalls, 2);
});
