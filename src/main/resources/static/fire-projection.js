function monthIndex(month) {
    const matched = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
    return matched ? Number(matched[1]) * 12 + Number(matched[2]) - 1 : NaN;
}

function scaleByGrowth(amount, factor, logFactor) {
    if (amount === 0) return 0;
    if (Number.isFinite(factor)) return amount * factor;
    return Math.sign(amount) * Math.exp(Math.log(Math.abs(amount)) + logFactor);
}

function projectFire({ capital, goal, start, target, contribution, nominal, inflation }) {
    const first = monthIndex(start);
    const months = monthIndex(target) - first;
    if (!(months > 0) || ![capital, goal, contribution, nominal, inflation].every(Number.isFinite)
            || goal <= 0 || contribution < 0 || nominal <= -100 || inflation <= -100) return null;
    const annualRate = (nominal - inflation) / (100 + inflation);
    // Avoid subtracting rounded logarithms unless the rate is near -1 or overflowed.
    const logRate = (annualRate >= -0.5 && Number.isFinite(annualRate) ? Math.log1p(annualRate)
            : Math.log(100 + nominal) - Math.log(100 + inflation)) / 12;
    const rate = Math.expm1(logRate);
    const exponent = months * logRate;
    const growth = Math.exp(exponent);
    const annuity = rate === 0 ? months : Math.expm1(exponent) / rate;
    const logAnnuity = Number.isFinite(annuity) ? Math.log(annuity)
            : exponent + Math.log(-Math.expm1(-exponent)) - Math.log(rate);
    // For modest changes compare the interest earned with the interest needed.
    // This avoids rounding the entire starting balance before testing the goal.
    const interest = Math.abs(exponent) < 0.5 ? capital * Math.expm1(exponent) : null;
    const grownCapital = interest === null ? scaleByGrowth(capital, growth, exponent) : capital + interest;
    const projected = grownCapital + scaleByGrowth(contribution, annuity, logAnnuity);
    const shortfall = interest === null ? goal - grownCapital : (goal - capital) - interest;
    const roundingError = 4 * Number.EPSILON * Math.abs(interest ?? grownCapital);
    // Preserve a positive flow when the exact result is below the floating-point range.
    const required = shortfall <= roundingError ? 0 : Math.max(Number.MIN_VALUE, Number.isFinite(annuity)
            ? shortfall / annuity : Math.exp(Math.log(shortfall) - logAnnuity));
    if (![projected, required].every(Number.isFinite)) return null;

    let elapsed = null;
    if (capital >= goal) {
        elapsed = 0;
    } else {
        const increase = capital * rate + contribution;
        if (increase > 0 && (rate >= 0 || goal * rate + contribution > 0)) {
            const duration = rate === 0 ? (goal - capital) / increase
                    : Math.log1p((goal - capital) * rate / increase) / logRate;
            // A theoretical whole month may land a few floating-point units above its integer.
            elapsed = Math.ceil(duration - 4 * Number.EPSILON * Math.max(1, duration));
            elapsed = Math.max(1, elapsed);
        }
    }
    const index = elapsed === null ? null : first + elapsed;
    const reached = index === null || index > monthIndex('9999-12') ? null
            : String(Math.floor(index / 12)).padStart(4, '0') + '-' + String(index % 12 + 1).padStart(2, '0');
    return { projected, required, reached, beyondCalendar: index !== null && reached === null };
}

function bindProjection(form) {
    const data = form.dataset;
    const formatter = new Intl.NumberFormat(document.documentElement.lang, {
        style: 'currency', currency: 'RUB', maximumFractionDigits: 2
    });
    const results = form.querySelector('[data-results]');
    const error = form.querySelector('[data-error]');
    form.addEventListener('input', () => { results.hidden = true; error.hidden = true; });
    form.addEventListener('submit', event => {
        event.preventDefault();
        const fields = form.elements;
        const scenario = projectFire({ capital: Number(data.capital), goal: Number(data.goal), start: data.start,
            target: fields.target.value, contribution: fields.contribution.valueAsNumber,
            nominal: fields.nominal.valueAsNumber, inflation: fields.inflation.valueAsNumber });
        error.hidden = scenario !== null;
        results.hidden = scenario === null;
        if (scenario === null) return;
        form.querySelector('[data-projected]').textContent = formatter.format(scenario.projected);
        form.querySelector('[data-required]').textContent = scenario.required > 0 && scenario.required < 0.01
                ? '< ' + formatter.format(0.01) : formatter.format(scenario.required);
        form.querySelector('[data-reached]').textContent = scenario.reached
                ?? (scenario.beyondCalendar ? data.beyond : data.unreachable);
    });
    form.hidden = false;
}

if (typeof document !== 'undefined') document.querySelectorAll('[data-fire-scenario]').forEach(bindProjection);
if (typeof module !== 'undefined') module.exports = { projectFire };
