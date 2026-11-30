const assert = require('node:assert/strict');
const { test } = require('node:test');
const { compare, readViaMcp } = require('../../../prototypes/financial-explanation/compare.cjs');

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
