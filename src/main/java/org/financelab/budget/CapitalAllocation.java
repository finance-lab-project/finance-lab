package org.financelab.budget;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import org.springframework.stereotype.Service;

@Service
class CapitalAllocation {
    record Holding(String identifier, String currency, BigDecimal value, BigDecimal rubles, String tradeDate,
                   String direct, boolean eligible, ExposureMappings.Mapping mapping, boolean cash) {
        public boolean canMapExposure() { return !cash && MoexQuotes.isIsin(identifier); }
    }

    record Report(List<Holding> holdings, List<String> incompleteAccounts, BigDecimal valued, BigDecimal covered,
                  int unpriced, int excluded, Map<String, BigDecimal> ownership, Map<String, BigDecimal> currencies,
                  Map<String, BigDecimal> lookThrough, Map<String, BigDecimal> factors) {
        public BigDecimal percent(BigDecimal value) {
            return covered.signum() == 0 ? null : value.movePointRight(2).divide(covered, 2, RoundingMode.HALF_UP);
        }
    }

    private final InvestmentLedger ledger;
    private final MarketValuations markets;
    private final ExchangeRates rates;
    private final ExposureMappings mappings;
    private final StockRefreshes stockRefreshes;

    CapitalAllocation(InvestmentLedger ledger, MarketValuations markets, ExchangeRates rates,
                      ExposureMappings mappings, StockRefreshes stockRefreshes) {
        this.ledger = ledger;
        this.markets = markets;
        this.rates = rates;
        this.mappings = mappings;
        this.stockRefreshes = stockRefreshes;
    }

    private String resolveInstrument(String owner, ExposureMappings.DatedTicker ticker,
                                     Map<ExposureMappings.DatedTicker, String> savedAliases) {
        String key = ticker.ticker();
        if (MoexQuotes.isIsin(key)) return key;
        String saved = savedAliases.get(ticker);
        if (ExposureMappings.UNRESOLVED.equals(saved) || key.equals(saved)) return ExposureMappings.UNRESOLVED;
        String observed = markets.stableInstrumentId(key, ticker.date());
        if (observed == null) return saved;
        if (observed.equals(key)) return mappings.markAmbiguous(owner, ticker);
        if (observed.equals(saved)) return saved;
        return mappings.recordAlias(owner, ticker, observed);
    }

    Report at(String owner, List<FireStore.Account> selected, LocalDate date) {
        var entries = new ArrayList<InvestmentLedger.Entry>();
        var incomplete = new ArrayList<String>();
        var retained = new LinkedHashMap<String, MarketValuations.Quote>();
        for (var account : selected) {
            var history = ledger.overviewHistory(owner, account.id(), date);
            if (history.latestOpening() != null && history.unknownOpeningComposition()) {
                incomplete.add(account.name());
                continue;
            }
            if (history.latestOpening() == null) {
                var activity = history.entries(); // Ledger entries are ordered newest first.
                if (activity.isEmpty() || (history.unknownOpeningComposition() && ledger.hasReportedCapitalBefore(
                        owner, account.id(), LocalDate.parse(activity.getLast().date())))) {
                    incomplete.add(account.name());
                }
            }
            entries.addAll(history.entries());
            for (var quote : stockRefreshes.retainedQuotes(account.id(), date)) {
                retained.merge(quote.instrument(), quote,
                        (first, next) -> next.tradeDate().isAfter(first.tradeDate()) ? next : first);
            }
        }
        var cash = new LinkedHashMap<String, BigDecimal>();
        for (var entry : entries) cash.merge(entry.currency(), entry.netCash(), BigDecimal::add);
        var holdings = new ArrayList<Holding>();
        cash.forEach((currency, amount) -> {
            if (amount.signum() != 0) holdings.add(new Holding(currency, currency, amount, convert(currency, amount, date),
                    null, "cash", true, null, true));
        });
        var savedAliases = mappings.aliases(owner);
        var instrumentIds = new LinkedHashMap<ExposureMappings.DatedTicker, String>();
        Function<ExposureMappings.DatedTicker, String> identify = ticker -> {
            if (!instrumentIds.containsKey(ticker)) instrumentIds.put(ticker, resolveInstrument(owner, ticker, savedAliases));
            return instrumentIds.get(ticker);
        };
        Function<InvestmentLedger.Entry, String> holdingId = entry -> {
            String key = MoexQuotes.holdingKey(entry.instrument());
            String id = identify.apply(new ExposureMappings.DatedTicker(key, LocalDate.parse(entry.date())));
            return MoexQuotes.isIsin(id) ? id : key;
        };
        var metadata = new LinkedHashMap<String, ExposureMappings.Mapping>();
        mappings.at(owner, date).forEach((instrument, mapping) -> {
            String id = identify.apply(new ExposureMappings.DatedTicker(MoexQuotes.holdingKey(instrument), mapping.effective()));
            if (!MoexQuotes.isIsin(id)) return;
            metadata.merge(id, mapping, (first, next) ->
                    next.effective().isAfter(first.effective())
                            || (next.effective().equals(first.effective()) && id.equals(next.instrument())) ? next : first);
        });
        var savedTypes = new LinkedHashMap<String, String>();
        for (var entry : entries) {
            if (entry.type().trade() && !entry.instrumentType().equals("unknown")) {
                savedTypes.merge(holdingId.apply(entry), entry.instrumentType(),
                        (first, next) -> first.equals(next) ? first : "unknown");
            }
        }
        for (var position : markets.identifiedPositions(entries, date, holdingId, identify, retained)) {
            var mapping = metadata.get(position.instrument());
            String direct = savedTypes.getOrDefault(position.instrument(), "unknown");
            var value = position.value() == null ? null : new BigDecimal(position.value());
            holdings.add(new Holding(position.instrument(), position.currency(), value,
                    convert(position.currency(), value, date), position.tradeDate(), direct,
                    value != null && !position.stale(), mapping, false));
        }
        return summarize(holdings, incomplete);
    }

    private BigDecimal convert(String currency, BigDecimal value, LocalDate date) {
        if (value == null) return null;
        var rate = rates.applicable(currency, date);
        return rate == null ? null : rate.convert(value);
    }

    static Report summarize(List<Holding> holdings, List<String> incomplete) {
        var ownership = new LinkedHashMap<String, BigDecimal>();
        var currencies = new LinkedHashMap<String, BigDecimal>();
        var lookThrough = new LinkedHashMap<String, BigDecimal>();
        var factors = new LinkedHashMap<String, BigDecimal>();
        BigDecimal covered = BigDecimal.ZERO, valued = BigDecimal.ZERO;
        int unpriced = 0, excluded = 0;
        for (var holding : holdings) {
            var value = holding.rubles();
            if (value == null) { unpriced++; continue; }
            valued = valued.add(value);
            if (!holding.eligible()) { excluded++; continue; }
            covered = covered.add(value);
            ownership.merge(holding.direct(), value, BigDecimal::add);
            var mapping = holding.mapping();
            if (holding.direct().equals("fund")) {
                distribute(lookThrough, value, mapping == null ? Map.of() : mapping.classes());
                distribute(currencies, value, mapping == null ? Map.of() : mapping.currencies());
            } else {
                lookThrough.merge(holding.direct(), value, BigDecimal::add);
                currencies.merge(holding.currency(), value, BigDecimal::add);
            }
            distribute(factors, value, mapping == null ? Map.of() : mapping.factors());
        }
        return new Report(holdings, incomplete, valued, covered, unpriced, excluded, ownership, currencies, lookThrough, factors);
    }

    private static void distribute(Map<String, BigDecimal> totals, BigDecimal value, Map<String, BigDecimal> weights) {
        var remainder = value;
        for (var entry : weights.entrySet()) {
            var part = value.multiply(entry.getValue()).movePointLeft(2);
            totals.merge(entry.getKey(), part, BigDecimal::add);
            remainder = remainder.subtract(part);
        }
        if (remainder.signum() != 0) totals.merge("unknown", remainder, BigDecimal::add);
    }
}
