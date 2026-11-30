package org.financelab.budget;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.time.YearMonth;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.core.env.StandardEnvironment;

class InvestmentOverviewTest {
    private final InvestmentOverview overview =
            new InvestmentOverview(new MarketValuations(true, new StandardEnvironment(), null));

    @Test
    void missingRubQuoteLeavesUsdTotalsAvailable() {
        var totals = overview.forMonth(List.of(
                new InvestmentLedger.Entry(1, "2026-10-01", InvestmentLedger.Type.TRANSFER_IN,
                        "", "", "", "250", "USD", ""),
                new InvestmentLedger.Entry(2, "2026-10-02", InvestmentLedger.Type.BUY,
                        "UNQUOTED", "1", "25", "", "RUB", "")), YearMonth.of(2026, 10)).totals();

        assertEquals(new InvestmentOverview.CurrencySummary("USD", "250", "250", "250", "0", "0", "250", "0"),
                totals.get(1));
        assertEquals(new InvestmentOverview.CurrencySummary("RUB", "Нет полной оценки", "-25", "0", "0",
                "0", "Нет полной оценки", "Нет полной оценки"), totals.get(0));
    }

    @Test
    void missingOpeningQuoteOnlyBlocksChangeAndProfitForItsCurrency() {
        var totals = overview.forMonth(List.of(
                new InvestmentLedger.Entry(1, "2026-09-30", InvestmentLedger.Type.BUY,
                        "UNQUOTED", "1", "25", "", "RUB", ""),
                new InvestmentLedger.Entry(2, "2026-10-01", InvestmentLedger.Type.SELL,
                        "UNQUOTED", "1", "30", "", "RUB", ""),
                new InvestmentLedger.Entry(3, "2026-10-01", InvestmentLedger.Type.TRANSFER_IN,
                        "", "", "", "250", "USD", "")), YearMonth.of(2026, 10)).totals();

        assertEquals(new InvestmentOverview.CurrencySummary("USD", "250", "250", "250", "0", "0", "250", "0"),
                totals.get(1));
        assertEquals(new InvestmentOverview.CurrencySummary("RUB", "5", "5", "0", "0", "0",
                "Нет полной оценки", "Нет полной оценки"), totals.get(0));
    }
}
