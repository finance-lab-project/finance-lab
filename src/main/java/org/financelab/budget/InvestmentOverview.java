package org.financelab.budget;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import org.springframework.stereotype.Component;

@Component
class InvestmentOverview {
    private static final BigDecimal ZERO = BigDecimal.ZERO;
    private final MarketValuations valuations;

    InvestmentOverview(MarketValuations valuations) {
        this.valuations = valuations;
    }

    record Snapshot(LocalDate date, boolean hasEntries, List<CurrencySummary> totals,
                    List<MarketValuations.Position> holdings) {}

    record CurrencySummary(String currency, String value, String cash, String inflows, String outflows,
                           String payouts, String change, String profit) {}

    Snapshot forMonth(List<InvestmentLedger.Entry> entries, YearMonth month) {
        LocalDate today = LocalDate.now(ZoneId.of("Europe/Moscow"));
        LocalDate start = month.atDay(1);
        LocalDate date = month.atEndOfMonth().isBefore(today) ? month.atEndOfMonth() : today;
        if (date.isBefore(start)) return new Snapshot(date, false, List.of(), List.of());

        var closing = snapshot(entries, date);
        var opening = snapshot(entries, start.minusDays(1));
        var inflows = new TreeMap<String, BigDecimal>();
        var outflows = new TreeMap<String, BigDecimal>();
        var payouts = new TreeMap<String, BigDecimal>();
        for (var entry : entries) {
            LocalDate day = LocalDate.parse(entry.date());
            if (day.isBefore(start) || day.isAfter(date)) continue;
            switch (entry.type()) {
                case TRANSFER_IN -> inflows.merge(entry.currency(), entry.gross(), BigDecimal::add);
                case TRANSFER_OUT -> outflows.merge(entry.currency(), entry.gross(), BigDecimal::add);
                case DIVIDEND, COUPON, INTEREST -> payouts.merge(entry.currency(), entry.gross(), BigDecimal::add);
                default -> { }
            }
        }

        var currencies = new TreeSet<>(closing.value.keySet());
        currencies.addAll(opening.value.keySet());
        var totals = currencies.stream().map(currency -> {
            var in = inflows.getOrDefault(currency, ZERO);
            var out = outflows.getOrDefault(currency, ZERO);
            var value = closing.incompleteCurrencies.contains(currency) ? null : closing.value.getOrDefault(currency, ZERO);
            var change = value != null && !opening.incompleteCurrencies.contains(currency)
                    ? value.subtract(opening.value.getOrDefault(currency, ZERO)) : null;
            var profit = change == null ? null : change.subtract(in).add(out);
            return new CurrencySummary(currency, display(value), display(closing.cash.getOrDefault(currency, ZERO)),
                    display(in), display(out), display(payouts.getOrDefault(currency, ZERO)),
                    display(change), display(profit));
        }).toList();
        return new Snapshot(date, !closing.cash.isEmpty(), totals, closing.holdings);
    }

    private record Valuation(Map<String, BigDecimal> cash, Map<String, BigDecimal> value,
                             Set<String> incompleteCurrencies, List<MarketValuations.Position> holdings) {}

    private Valuation snapshot(List<InvestmentLedger.Entry> entries, LocalDate date) {
        var cash = new TreeMap<String, BigDecimal>();
        for (var entry : entries) {
            if (!LocalDate.parse(entry.date()).isAfter(date)) {
                cash.merge(entry.currency(), entry.cashDelta(), BigDecimal::add);
            }
        }
        var value = new TreeMap<>(cash);
        var holdings = valuations.asOf(entries, date, true);
        var incompleteCurrencies = new TreeSet<String>();
        for (var holding : holdings) {
            if (holding.value() == null) {
                if (holding.currency() != null) {
                    incompleteCurrencies.add(holding.currency());
                    value.putIfAbsent(holding.currency(), ZERO);
                } else {
                    incompleteCurrencies.addAll(positionCurrencies(entries, date, holding.instrument()));
                }
            } else {
                value.merge(holding.currency(), new BigDecimal(holding.value()), BigDecimal::add);
            }
        }
        return new Valuation(cash, value, incompleteCurrencies, holdings);
    }

    private static List<String> positionCurrencies(List<InvestmentLedger.Entry> entries, LocalDate date,
                                                   String instrument) {
        // Without a quote, use the ledger currencies with outstanding units for this instrument.
        var unitsByCurrency = new TreeMap<String, BigDecimal>();
        for (var entry : entries) {
            if (!entry.type().trade() || LocalDate.parse(entry.date()).isAfter(date)
                    || !instrument.equals(MoexQuotes.holdingKey(entry.instrument()))) continue;
            var units = new BigDecimal(entry.units());
            unitsByCurrency.merge(entry.currency(),
                    entry.type() == InvestmentLedger.Type.SELL ? units.negate() : units, BigDecimal::add);
        }
        return unitsByCurrency.entrySet().stream().filter(entry -> entry.getValue().signum() != 0)
                .map(Map.Entry::getKey).toList();
    }

    private static String display(BigDecimal value) {
        return value == null ? "Нет полной оценки" : value.stripTrailingZeros().toPlainString();
    }
}
