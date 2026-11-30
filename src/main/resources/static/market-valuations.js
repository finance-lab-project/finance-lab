(() => {
    const messages = document.currentScript.dataset;
    const panel = document.querySelector('#market-valuations');
    const button = panel.querySelector('[data-refresh]');
    const interval = panel.querySelector('[data-interval]');
    const status = panel.querySelector('[role="status"]');
    const positions = panel.querySelector('[data-positions]');
    const manualRefresh = panel.querySelector('[data-manual-refresh]');
    const lastRefresh = manualRefresh.querySelector('time');
    const preference = 'valuation-interval:' + panel.dataset.url;
    const moscowClock = new Intl.DateTimeFormat(document.documentElement.lang, {
        timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    });
    const tradeDate = document.documentElement.lang === 'en'
        ? new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' }) : null;
    const dayMs = 86400000;
    let timer;
    let midnightTimer;
    let quotes = [];
    let refreshing = false;

    function render(position, today) {
        const item = document.createElement('li');
        const holding = position.instrument + ' · ' + messages.units + ': ' + position.units;
        if (!position.tradeDate) {
            item.textContent = holding + ' · ' + messages.noQuote;
            return item;
        }
        const age = today === null ? position.ageDays : (today - Date.parse(position.tradeDate)) / dayMs;
        const details = [
            holding,
            position.source,
            messages.board + ': ' + position.board,
            messages.quote + ': ' + position.price + ' ' + position.quoteUnit,
            messages.quoteCurrency + ': ' + position.currency,
            messages.tradeDate + ': ' + (tradeDate ? tradeDate.format(new Date(position.tradeDate)) : position.tradeDate),
            messages.ageDays + ': ' + age,
        ];
        if (today !== null && age > 7) details.push(messages.stale);
        if (position.nominal !== null) {
            details.push(messages.nominal + ': ' + position.nominal + ' ' + position.currency,
                messages.accrued + ': ' + (position.accrued === null ? messages.noData : position.accrued + ' ' + position.currency),
                messages.cleanValue + ': ' + position.cleanValue + ' ' + position.currency);
        }
        details.push(messages.value + ': ' + (position.value === null ? messages.noData : position.value + ' ' + position.currency));
        item.textContent = details.join(' · ');
        return item;
    }

    function renderQuotes(nextQuotes = quotes) {
        clearTimeout(midnightTimer);
        let today = null;
        if (Number(interval.value) > 0) {
            const now = new Date();
            const parts = Object.fromEntries(moscowClock.formatToParts(now).map(part => [part.type, part.value]));
            today = Date.UTC(parts.year, parts.month - 1, parts.day);
            const elapsed = ((Number(parts.hour) * 60 + Number(parts.minute)) * 60 + Number(parts.second))
                * 1000 + now.getUTCMilliseconds();
            midnightTimer = setTimeout(renderQuotes, dayMs - elapsed);
        }
        positions.replaceChildren(...nextQuotes.map(position => render(position, today)));
        quotes = nextQuotes;
    }

    function schedule() {
        clearTimeout(timer);
        if (!refreshing && Number(interval.value) > 0) {
            timer = setTimeout(refresh, Number(interval.value) * 60000);
        }
    }

    async function refresh(byButton = false) {
        if (refreshing) return;
        clearTimeout(timer);
        refreshing = true;
        button.disabled = true;
        status.textContent = messages.refreshing;
        try {
            const response = await fetch(panel.dataset.url, {
                cache: 'no-store',
                headers: { Accept: 'application/json' },
            });
            if (!response.ok) throw new Error('Quote request failed');
            const data = await response.json();
            if (!Array.isArray(data)) throw new Error('Invalid quote response');
            renderQuotes(data);
            if (byButton) {
                const now = new Date();
                lastRefresh.dateTime = now.toISOString();
                lastRefresh.textContent = moscowClock.format(now) + ' (' + messages.msk + ')';
            }
            status.textContent = quotes.length ? messages.checked : messages.noPositions;
        } catch {
            if (Number(interval.value) > 0) renderQuotes();
            status.textContent = positions.childElementCount
                ? messages.refreshCached
                : messages.refreshFailed;
        } finally {
            refreshing = false;
            button.disabled = false;
            schedule();
        }
    }

    try {
        const saved = sessionStorage.getItem(preference);
        if (Array.from(interval.options).some(option => option.value === saved)) interval.value = saved;
    } catch {
        // Refresh still works when browser storage is unavailable.
    }
    interval.addEventListener('change', () => {
        try {
            sessionStorage.setItem(preference, interval.value);
        } catch {
            // The selection remains active on this page.
        }
        manualRefresh.hidden = Number(interval.value) > 0;
        renderQuotes();
        schedule();
    });
    manualRefresh.hidden = Number(interval.value) > 0;
    button.addEventListener('click', () => refresh(true));
    refresh();
})();
