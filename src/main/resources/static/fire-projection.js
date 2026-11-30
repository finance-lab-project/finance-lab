function monthIndex(month) {
    const matched = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
    return matched ? Number(matched[1]) * 12 + Number(matched[2]) - 1 : NaN;
}

function scaleByGrowth(amount, factor, logFactor) {
    if (amount === 0) return 0;
    if (Number.isFinite(factor)) return amount * factor;
    return Math.sign(amount) * Math.exp(Math.log(Math.abs(amount)) + logFactor);
}

// Express decimal inputs as integers in a common unit, preserving their ratios.
function decimalIntegers(values) {
    const parts = values.map(value => {
        const [mantissa, exponent = '0'] = String(value).split('e');
        const decimals = mantissa.split('.')[1]?.length ?? 0;
        return { digits: BigInt(mantissa.replace('.', '')), power: Number(exponent) - decimals };
    });
    const unit = Math.min(...parts.map(part => part.power));
    return parts.map(part => part.digits * 10n ** BigInt(part.power - unit));
}

function ratioAsNumber(numerator, denominator) {
    if (numerator === 0n) return 0;
    const magnitude = numerator < 0n ? -numerator : numerator;
    const places = 18 + denominator.toString().length - magnitude.toString().length;
    const digits = places >= 0 ? numerator * 10n ** BigInt(places) / denominator
            : numerator / (denominator * 10n ** BigInt(-places));
    return Number(digits.toString() + 'e' + String(-places));
}

function monthlyGain(balance, flow, rate, logRate, nominal, inflation) {
    const interest = balance * rate;
    const gain = flow + interest;
    if (interest >= 0 || Math.abs(gain) > Math.sqrt(Number.EPSILON) * Math.abs(interest)) return gain;

    const factor = Math.exp(logRate);
    const neutral = (balance - flow) / balance;
    if (neutral <= 0) return balance * factor + (flow - balance);
    // gain = balance × (factor − neutral). Their difference can round to zero
    // even when the decimal annual inputs put the goal on one side of equilibrium.
    // Subtract the twelfth powers exactly, then divide by their geometric sum.
    const [b, f] = decimalIntegers([balance, flow]);
    const [hundred, n, i] = decimalIntegers([100, nominal, inflation]);
    const b12 = b ** 12n;
    const difference = (hundred + n) * b12 - (hundred + i) * (b - f) ** 12n;
    const annualGap = ratioAsNumber(difference, (hundred + i) * b12);
    let sum = 0;
    for (let j = 0; j < 12; j++) sum += factor ** j * neutral ** (11 - j);
    return balance * annualGap / sum;
}

function monthsToGoal(capital, goal, contribution, rate, logRate, nominal, inflation) {
    if (capital >= goal) return 0;
    const initialGain = monthlyGain(capital, contribution, rate, logRate, nominal, inflation);
    if (initialGain <= 0) return null;

    const gainAtGoal = monthlyGain(goal, contribution, rate, logRate, nominal, inflation);
    if (gainAtGoal <= 0) return null;
    let months = (goal - capital) / initialGain;
    if (rate !== 0) {
        const change = (goal - capital) * rate / initialGain;
        // Near equilibrium 1 + change loses the small positive remaining gain.
        const logRatio = change <= -0.5 || !Number.isFinite(change)
                ? Math.log(gainAtGoal) - Math.log(initialGain) : Math.log1p(change);
        months = logRatio / logRate;
    }
    if (!Number.isFinite(months)) return Infinity;
    // An exact whole month can land a few floating-point units above its integer.
    return Math.max(1, Math.ceil(months - 4 * Number.EPSILON * Math.max(1, months)));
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

    const elapsed = monthsToGoal(capital, goal, contribution, rate, logRate, nominal, inflation);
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
