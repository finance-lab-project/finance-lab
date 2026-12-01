package org.financelab.budget;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.json.JsonMapper;

@Service
class StockRefreshes {
    record Saved(String succeededAt, String positions, boolean failed) {}

    private final JdbcClient jdbc;
    private final MarketValuations markets;
    private final JsonMapper json;

    private final ExposureMappings mappings;

    StockRefreshes(JdbcClient jdbc, MarketValuations markets, JsonMapper json, ExposureMappings mappings) {
        this.jdbc = jdbc;
        this.markets = markets;
        this.json = json;
        this.mappings = mappings;
    }

    Saved saved(long account) {
        return jdbc.sql("SELECT succeeded_at, positions, failed FROM investment_stock_refresh WHERE account_id = ?")
                .param(account).query((rs, i) -> new Saved(rs.getString(1), rs.getString(2), rs.getBoolean(3)))
                .optional().orElse(new Saved(null, "[]", false));
    }

    Saved forDisplay(String owner, long account, List<InvestmentLedger.Entry> entries) {
        var receipt = saved(account);
        if (receipt.succeededAt() == null) return receipt;
        var old = Arrays.asList(json.readValue(receipt.positions(), MarketValuations.Position[].class));
        if (old.stream().allMatch(p -> MoexQuotes.isIsin(p.instrument()))) return receipt;
        var date = Instant.parse(receipt.succeededAt()).atZone(ZoneId.of("Europe/Moscow")).toLocalDate();
        var identify = markets.savedIdentities(owner, mappings);
        boolean hasLegacyAlias = entries.stream()
                .filter(e -> e.type().trade() && !LocalDate.parse(e.date()).isAfter(date))
                .anyMatch(e -> {
                    String symbol = MoexQuotes.holdingKey(e.instrument());
                    return !MoexQuotes.isIsin(symbol) && MoexQuotes.isIsin(markets.holdingId(e, identify))
                            && old.stream().anyMatch(p -> p.instrument().equals(symbol));
                });
        boolean rawQuote = old.stream().anyMatch(p -> !MoexQuotes.isIsin(p.instrument()) && p.tradeDate() != null);
        if (!hasLegacyAlias && !rawQuote) return receipt;
        // Later edits can invalidate a reconstruction. Only ISIN-keyed cached prices can be shown as verified.
        if (!quantities(old).equals(quantities(markets.positions(entries, date, id -> null)))) {
            var historical = old.stream().map(p -> MoexQuotes.isIsin(p.instrument()) ? p
                    : MarketValuations.withoutQuote(p.instrument(), p.units())).toList();
            return new Saved(receipt.succeededAt(), json.writeValueAsString(historical), receipt.failed());
        }

        var quotes = new HashMap<String, MarketValuations.Quote>();
        for (var p : old) {
            if (MoexQuotes.isIsin(p.instrument()) && p.tradeDate() != null) {
                quotes.put(p.instrument(), new MarketValuations.Quote(p.instrument(), LocalDate.parse(p.tradeDate()),
                        p.board(), p.currency(), new BigDecimal(p.price()), decimal(p.nominal()), decimal(p.accrued())));
            }
        }
        var positions = markets.identifiedPositions(entries, date, identify, quotes::get);
        return new Saved(receipt.succeededAt(), json.writeValueAsString(positions), receipt.failed());
    }

    private static BigDecimal decimal(String value) {
        return value == null ? null : new BigDecimal(value);
    }

    private static Map<String, BigDecimal> quantities(List<MarketValuations.Position> positions) {
        var result = new HashMap<String, BigDecimal>();
        for (var p : positions) result.merge(p.instrument(), new BigDecimal(p.units()), BigDecimal::add);
        result.replaceAll((id, n) -> n.stripTrailingZeros());
        return result;
    }

    List<MarketValuations.Position> current(String owner, List<InvestmentLedger.Entry> entries, Clock clock) {
        var date = LocalDate.now(clock.withZone(ZoneId.of("Europe/Moscow")));
        var identify = markets.identities(owner, mappings);
        return markets.identifiedPositions(entries, date, identify, id -> markets.ledgerQuote(id, date, identify));
    }

    private boolean lostLegacyQuote(String owner, List<InvestmentLedger.Entry> entries, Saved prior,
                                    List<MarketValuations.Position> fresh) {
        if (prior.succeededAt() == null) return false;
        var rawPriced = new HashSet<String>();
        for (var p : json.readValue(prior.positions(), MarketValuations.Position[].class)) {
            if (!MoexQuotes.isIsin(p.instrument()) && p.tradeDate() != null) rawPriced.add(p.instrument());
        }
        if (rawPriced.isEmpty()) return false;
        var date = Instant.parse(prior.succeededAt()).atZone(ZoneId.of("Europe/Moscow")).toLocalDate();
        var identify = markets.savedIdentities(owner, mappings);
        var missing = new HashSet<String>();
        fresh.stream().filter(p -> p.tradeDate() == null).forEach(p -> missing.add(p.instrument()));
        return entries.stream().filter(e -> e.type().trade() && !LocalDate.parse(e.date()).isAfter(date)
                        && rawPriced.contains(MoexQuotes.holdingKey(e.instrument())))
                .anyMatch(e -> missing.contains(markets.holdingId(e, identify)));
    }

    @Transactional(noRollbackFor = ResponseStatusException.class)
    Saved refresh(long account, List<InvestmentLedger.Entry> entries, Clock clock) {
        try {
            String owner = jdbc.sql("SELECT owner FROM investment_account WHERE id = ?")
                    .param(account).query(String.class).single();
            var positions = current(owner, entries, clock);
            if (positions.isEmpty()) {
                jdbc.sql("UPDATE investment_stock_refresh SET failed = 0 WHERE account_id = ?").param(account).update();
                return new Saved(null, "[]", false);
            }
            if (positions.stream().noneMatch(position -> position.tradeDate() != null)
                    || lostLegacyQuote(owner, entries, saved(account), positions)) {
                throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
            }
            var result = new Saved(clock.instant().toString(), json.writeValueAsString(positions), false);
            // A never-quoted holding can coexist with dated quotes. Keep the whole last snapshot
            // if an open holding that previously had a dated quote no longer has one.
            int written = jdbc.sql("""
                    INSERT INTO investment_stock_refresh (account_id, succeeded_at, positions, failed) VALUES (?, ?, ?, 0)
                    ON CONFLICT (account_id) DO UPDATE SET succeeded_at = excluded.succeeded_at,
                        positions = excluded.positions, failed = 0
                    WHERE NOT EXISTS (
                        SELECT 1 FROM json_each(investment_stock_refresh.positions) prior
                        JOIN json_each(excluded.positions) fresh
                            ON (fresh.value ->> 'instrument') = (prior.value ->> 'instrument')
                        WHERE prior.value ->> 'tradeDate' IS NOT NULL AND fresh.value ->> 'tradeDate' IS NULL
                    )
                    """).params(account, result.succeededAt(), result.positions()).update();
            if (written == 0) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
            return result;
        } catch (ResponseStatusException unavailable) {
            jdbc.sql("""
                    INSERT INTO investment_stock_refresh (account_id, failed) VALUES (?, 1)
                    ON CONFLICT (account_id) DO UPDATE SET failed = 1
                    """).param(account).update();
            throw unavailable;
        }
    }
}
