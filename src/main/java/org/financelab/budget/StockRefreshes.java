package org.financelab.budget;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.json.JsonMapper;

@Service
class StockRefreshes {
    record Saved(String succeededAt, String positions, boolean failed) {}

    private final JdbcClient jdbc;
    private final MarketValuations markets;
    private final JsonMapper json;

    StockRefreshes(JdbcClient jdbc, MarketValuations markets, JsonMapper json) {
        this.jdbc = jdbc;
        this.markets = markets;
        this.json = json;
    }

    Saved saved(long account) {
        return jdbc.sql("SELECT succeeded_at, positions, failed FROM investment_stock_refresh WHERE account_id = ?")
                .param(account).query((rs, i) -> new Saved(rs.getString(1), rs.getString(2), rs.getBoolean(3)))
                .optional().orElse(new Saved(null, "[]", false));
    }

    Saved refresh(long account, List<InvestmentLedger.Entry> entries, Clock clock) {
        List<MarketValuations.Position> positions;
        try {
            positions = markets.asOf(entries, LocalDate.now(clock.withZone(ZoneId.of("Europe/Moscow"))));
            if (positions.stream().anyMatch(position -> position.tradeDate() == null)) {
                throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
            }
        } catch (ResponseStatusException unavailable) {
            jdbc.sql("""
                    INSERT INTO investment_stock_refresh (account_id, failed) VALUES (?, 1)
                    ON CONFLICT (account_id) DO UPDATE SET failed = 1
                    """).param(account).update();
            throw unavailable;
        }
        if (positions.isEmpty()) {
            jdbc.sql("UPDATE investment_stock_refresh SET failed = 0 WHERE account_id = ?").param(account).update();
            return new Saved(null, "[]", false);
        }
        var result = new Saved(clock.instant().toString(), json.writeValueAsString(positions), false);
        jdbc.sql("""
                INSERT INTO investment_stock_refresh (account_id, succeeded_at, positions, failed) VALUES (?, ?, ?, 0)
                ON CONFLICT (account_id) DO UPDATE SET succeeded_at = excluded.succeeded_at,
                    positions = excluded.positions, failed = 0
                """).params(account, result.succeededAt(), result.positions()).update();
        return result;
    }
}
