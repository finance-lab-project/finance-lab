const test = require('node:test');
const assert = require('node:assert/strict');
const { projectFire } = require('../../main/resources/static/fire-projection.js');
const input = { start: '2026-11', target: '2027-11', capital: 100, goal: 220, contribution: 10, nominal: 0, inflation: 0 };

test('real end-month flows and a calendar goal date', () => {
    const expected = { projected: 220, required: 10, reached: '2027-11', beyondCalendar: false };
    assert.deepEqual(projectFire(input), expected);
    assert.deepEqual(projectFire({ ...input, nominal: 8, inflation: 8 }), expected);
    const growing = projectFire({ ...input, nominal: 21, inflation: 10, goal: 110, contribution: 0 });
    assert.ok(Math.abs(growing.projected - 110) < 1e-9);
    assert.equal(growing.reached, '2027-11');
});
test('missing inputs, already reached and unreachable goals', () => {
    assert.equal(projectFire({ ...input, nominal: NaN }), null);
    assert.equal(projectFire({ ...input, target: input.start }), null);
    assert.equal(projectFire({ ...input, goal: 90 }).reached, input.start);
    assert.equal(projectFire({ ...input, contribution: 0 }).reached, null);
    assert.equal(projectFire({ ...input, inflation: 90, contribution: 1 }).reached, null);
});
