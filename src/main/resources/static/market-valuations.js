(() => {
    const panel = document.querySelector('#market-valuations');
    const button = panel.querySelector('[data-refresh]');
    const interval = panel.querySelector('[data-interval]');
    const status = panel.querySelector('[role="status"]');
    const positions = panel.querySelector('[data-positions]');
    const preference = 'valuation-interval:' + panel.dataset.url;
    let timer;
    let refreshing = false;

    function render(position) {
        const item = document.createElement('li');
        const holding = position.instrument + ' · Количество: ' + position.units;
        if (!position.tradeDate) {
            item.textContent = holding + ' · Нет котировки';
            return item;
        }
        const details = [
            holding,
            position.source,
            'Режим торгов: ' + position.board,
            'Котировка: ' + position.price + ' ' + position.quoteUnit,
            'Валюта: ' + position.currency,
            'Дата торгов: ' + position.tradeDate,
            'Возраст (дней): ' + position.ageDays,
        ];
        if (position.stale) details.push('Котировка устарела');
        if (position.nominal !== null) {
            details.push('Номинал: ' + position.nominal + ' ' + position.currency,
                'НКД за единицу: ' + (position.accrued === null ? 'нет данных' : position.accrued + ' ' + position.currency),
                'Оценка без НКД: ' + position.cleanValue + ' ' + position.currency);
        }
        details.push('Оценка: ' + (position.value === null ? 'нет данных' : position.value + ' ' + position.currency));
        item.textContent = details.join(' · ');
        return item;
    }

    function schedule() {
        clearTimeout(timer);
        if (!refreshing && Number(interval.value) > 0) {
            timer = setTimeout(refresh, Number(interval.value) * 60000);
        }
    }

    async function refresh() {
        if (refreshing) return;
        clearTimeout(timer);
        refreshing = true;
        button.disabled = true;
        status.textContent = 'Обновление котировок…';
        try {
            const response = await fetch(panel.dataset.url, {
                cache: 'no-store',
                headers: { Accept: 'application/json' },
                signal: AbortSignal.timeout(10000),
            });
            if (!response.ok) throw new Error('Quote request failed');
            const data = await response.json();
            positions.replaceChildren(...data.map(render));
            status.textContent = data.length ? 'Котировки проверены.' : 'Открытых позиций нет.';
        } catch {
            status.textContent = positions.childElementCount
                ? 'Не удалось обновить котировки. Показаны последние полученные данные.'
                : 'Не удалось получить котировки. Повторите обновление.';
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
        schedule();
    });
    button.addEventListener('click', refresh);
    refresh();
})();
