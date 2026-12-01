package org.financelab.budget;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.financelab.budget.InvestmentLedger.Entry;
import org.financelab.budget.InvestmentLedger.Type;
import org.jsoup.Jsoup;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.mock.web.MockServletContext;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.support.GenericWebApplicationContext;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class CapitalAllocationTest {
    @TempDir Path directory;

    @Test
    void selectedCapitalReconcilesAcrossDatedViewsAndPrivateMappings() throws Exception {
        try (var app = new SpringApplicationBuilder(FinanceLabApplication.class).profiles("fixture")
                .contextFactory(t -> new GenericWebApplicationContext(new MockServletContext()))
                .run("--spring.datasource.url=jdbc:sqlite:" + directory.resolve("risk.sqlite"), "--budget.current-month=2026-12",
                        "--budget.instrument-catalogue.synthetic=true", "--budget.owner-a-password=fixture-owner-a",
                        "--budget.owner-b-password=fixture-owner-b", "--logging.level.root=WARN")) {
            var mvc = MockMvcBuilders.webAppContextSetup((GenericWebApplicationContext) app).build();
            var store = app.getBean(FireStore.class);
            var ledger = app.getBean(InvestmentLedger.class);
            var allocation = app.getBean(CapitalAllocation.class);
            String owner = "owner-a", isin = "XX0000000033";
            app.getBean(InvestmentStore.class).addAccount(owner, "Test portfolio");
            long id = store.accounts(owner).getFirst().id();
            store.saveAccounts(owner, List.of(id));
            var accounts = store.accounts(owner);
            ledger.add(owner, id, new Entry(0, "2026-11-25", Type.TRANSFER_IN, "", "", "", "100", "RUB", "0"), null);
            mvc.perform(post("/investments/2026-11/accounts/" + id + "/ledger").principal(() -> owner)
                    .param("date", "2026-11-25").param("type", "BUY").param("instrument", isin)
                    .param("units", "0.5").param("unitPrice", "40").param("currency", "RUB")
                    .param("instrumentType", "fund")).andExpect(status().is3xxRedirection());
            ledger.add(owner, id, new Entry(0, "2026-11-25", Type.BUY, "DEMOF", "0.5", "40", "",
                    "RUB", "0", "fund"), null);
            LocalDate seven = LocalDate.parse("2026-12-04");
            var initial = allocation.at(owner, accounts, seven);
            assertThat(initial.covered()).isEqualByComparingTo("100");
            assertThat(initial.ownership().get("fund")).isEqualByComparingTo("40");
            assertThat(initial.lookThrough().get("unknown")).isEqualByComparingTo("40");

            var beforeQuote = allocation.at(owner, accounts, LocalDate.parse("2026-11-26"));
            assertThat(beforeQuote.valued()).isEqualByComparingTo("60");
            assertThat(beforeQuote.unpriced()).isOne();

            var moex = mock(MoexQuotes.class);
            when(moex.stableInstrumentId("DEMOF", LocalDate.parse("2026-11-25"))).thenReturn(isin);

            var live = new CapitalAllocation(ledger, new MarketValuations(false, new MockEnvironment(), moex),
                    app.getBean(ExchangeRates.class), app.getBean(ExposureMappings.class));
            var unquoted = live.at(owner, accounts, seven);
            verify(moex).latest(eq(isin), eq(seven), any());
            assertThat(unquoted.holdings().stream().filter(h -> h.identifier().equals(isin)).findFirst().orElseThrow())
                    .satisfies(holding -> {
                        assertThat(holding.direct()).isEqualTo("fund");
                        assertThat(holding.value()).isNull();
                    });

            String route = "/fire/allocation";
            mvc.perform(post(route).principal(() -> owner).param("instrument", isin).param("date", seven.toString())
                    .param("effective", "2026-12-01").param("source", "Synthetic fund disclosure")
                    .param("classes", "equity=75\nbond=25").param("currencies", "USD=60\nEUR=25")
                    .param("factors", "Energy=60")).andExpect(status().is3xxRedirection());
            var mapped = allocation.at(owner, accounts, seven);
            assertThat(mapped.holdings().stream().filter(h -> !h.cash())).singleElement().satisfies(holding -> {
                assertThat(holding.identifier()).isEqualTo(isin);
                assertThat(holding.rubles()).isEqualByComparingTo("40");
                assertThat(holding.mapping().instrument()).isEqualTo(isin);
                assertThat(holding.mapping().effective()).isEqualTo(LocalDate.parse("2026-12-01"));
            });
            // A later report can still link the original trades and disclosure during an ISS outage.
            when(moex.stableInstrumentId("DEMOF", LocalDate.parse("2026-11-25"))).thenReturn(null);
            var reopened = new CapitalAllocation(ledger, new MarketValuations(false, new MockEnvironment(), moex),
                    app.getBean(ExchangeRates.class), app.getBean(ExposureMappings.class));
            var offline = reopened.at(owner, accounts, seven);
            assertThat(offline.holdings()).filteredOn(h -> !h.cash()).singleElement().satisfies(holding -> {
                assertThat(holding.identifier()).isEqualTo(isin);
                assertThat(holding.mapping().source()).isEqualTo("Synthetic fund disclosure");
                assertThat(holding.value()).isNull();
            });
            assertBreakdown(mapped.ownership(), Map.of("cash", "60", "fund", "40"));
            assertBreakdown(mapped.lookThrough(), Map.of("cash", "60", "equity", "30", "bond", "10"));
            assertBreakdown(mapped.currencies(), Map.of("RUB", "60", "USD", "24", "EUR", "10", "unknown", "6"));
            assertBreakdown(mapped.factors(), Map.of("Energy", "24", "unknown", "76"));
            assertThat(allocation.at(owner, accounts, LocalDate.parse("2026-11-30")).lookThrough().get("unknown"))
                    .isEqualByComparingTo("40");
            assertThat(app.getBean(ExposureMappings.class).at("owner-b", seven)).isEmpty();

            var page = Jsoup.parse(mvc.perform(get(route).principal(() -> owner).param("date", seven.toString()))
                    .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
            assertThat(page.text()).contains("Synthetic fund disclosure", "Energy");
            assertThat(page.select("form textarea[name=classes]").text()).contains("equity=75");
            mvc.perform(post(route).principal(() -> owner).param("instrument", isin).param("date", seven.toString())
                    .param("effective", "2026-12-01").param("source", "Invalid")
                    .param("classes", "equity=75\nbond=26").param("factors", "")).andExpect(status().is(422));
            assertThat(allocation.at(owner, accounts, seven).lookThrough().get("equity")).isEqualByComparingTo("30");
            mvc.perform(post(route).principal(() -> "owner-b").param("instrument", isin).param("date", seven.toString())
                    .param("effective", "2026-12-01").param("source", "Other owner")
                    .param("classes", "").param("factors", "")).andExpect(status().isNotFound());
            mvc.perform(post(route).principal(() -> owner).param("instrument", isin).param("date", seven.toString())
                    .param("effective", "2026-12-03").param("source", "Later disclosure")
                    .param("classes", "equity=50").param("currencies", "USD=25").param("factors", "Energy=50"))
                    .andExpect(status().is3xxRedirection());
            var earlier = allocation.at(owner, accounts, seven.minusDays(2));
            assertThat(earlier.currencies().get("USD")).isEqualByComparingTo("24");
            var later = allocation.at(owner, accounts, seven.minusDays(1));
            assertBreakdown(later.ownership(), Map.of("cash", "60", "fund", "40"));
            assertBreakdown(later.lookThrough(), Map.of("cash", "60", "equity", "20", "unknown", "20"));
            assertBreakdown(later.currencies(), Map.of("RUB", "60", "USD", "10", "unknown", "30"));
            assertBreakdown(later.factors(), Map.of("Energy", "20", "unknown", "80"));
            var refreshes = app.getBean(StockRefreshes.class);
            var refreshTime = Instant.parse("2026-12-04T20:59:30Z");
            refreshes.refresh(id, ledger.read(owner, id), Clock.fixed(refreshTime, ZoneOffset.UTC));
            assertThat(allocation.at(owner, accounts, seven).covered()).isEqualByComparingTo("100");
            var eight = allocation.at(owner, accounts, seven.plusDays(1));
            assertThat(eight.valued()).isEqualByComparingTo("100");
            assertThat(eight.covered()).isEqualByComparingTo("60");
            assertThat(eight.excluded()).isOne();
            assertThat(eight.holdings().stream().filter(h -> h.identifier().equals(isin)).findFirst().orElseThrow())
                    .satisfies(holding -> {
                        assertThat(holding.tradeDate()).isEqualTo("2026-11-27");
                        assertThat(holding.rubles()).isEqualByComparingTo("40");
                    });
            assertThat(refreshes.saved(id).succeededAt()).isEqualTo(refreshTime.toString());

            // Reported monthly capital and the itemized ledger are independent inputs.
            app.getBean(InvestmentStore.class).saveMonth(owner, id, java.time.YearMonth.of(2026, 11),
                    new InvestmentStore.Figures(9000, 0));
            var withReportedBalance = allocation.at(owner, accounts, seven);
            assertThat(withReportedBalance.incompleteAccounts()).isEmpty();
            assertThat(withReportedBalance.valued()).isEqualByComparingTo("100");
            assertBreakdown(withReportedBalance.ownership(), Map.of("cash", "60", "fund", "40"));
            assertThat(ledger.latestSnapshot(owner, id, java.time.YearMonth.from(seven)).orElseThrow().closingValue())
                    .isEqualTo(9000);

            // A ticker that identifies two different securities must not inherit either disclosure.
            when(moex.stableInstrumentId("DEMOF", LocalDate.parse("2026-11-25"))).thenReturn("XX0000000025");
            var conflicting = live.at(owner, accounts, seven);
            assertThat(conflicting.holdings()).filteredOn(h -> "DEMOF".equals(h.identifier()))
                    .singleElement().satisfies(holding -> assertThat(holding.mapping()).isNull());
            assertThat(app.getBean(ExposureMappings.class).aliases("owner-b")).isEmpty();
            mvc.perform(post(route).principal(() -> owner).param("instrument", "DEMOF").param("date", seven.toString())
                    .param("effective", "2026-12-01").param("source", "Ambiguous disclosure")
                    .param("classes", "equity=100").param("factors", "Energy=100"))
                    .andExpect(status().is(422));
            var exposures = app.getBean(ExposureMappings.class);
            assertThat(exposures.at(owner, seven)).doesNotContainKey("DEMOF");
            // Even a disclosure written by an older version must not attach to this shared ticker.
            app.getBean(JdbcClient.class).sql("""
                    INSERT INTO fire_exposure_mapping (owner, instrument, effective, source, direct, classes, factors)
                    VALUES (?, 'DEMOF', '2026-12-01', 'Legacy ticker disclosure', 'fund', 'equity=100', 'Energy=100')
                    """).param(owner).update();
            when(moex.latest(eq("DEMOF"), eq(seven), any())).thenReturn(new MarketValuations.Quote(
                    "XX0000000025", seven, "TEST", "RUB", new BigDecimal("4000"), null, null));
            when(moex.latest(eq(isin), eq(seven), any())).thenReturn(new MarketValuations.Quote(
                    isin, seven, "TEST", "RUB", new BigDecimal("40"), null, null));
            var ambiguous = live.at(owner, accounts, seven);
            assertThat(ambiguous.valued()).isEqualByComparingTo("80");
            assertThat(ambiguous.covered()).isEqualByComparingTo("80");
            assertThat(ambiguous.unpriced()).isOne();
            assertThat(ambiguous.ownership().get("cash")).isEqualByComparingTo("60");
            assertThat(ambiguous.ownership().get("fund")).isEqualByComparingTo("20");
            assertThat(ambiguous.holdings()).filteredOn(h -> isin.equals(h.identifier()))
                    .singleElement().satisfies(holding -> assertThat(holding.rubles()).isEqualByComparingTo("20"));
            verify(moex, never()).latest(eq("DEMOF"), eq(seven), any());
            assertThat(ambiguous.holdings()).filteredOn(h -> "DEMOF".equals(h.identifier()))
                    .singleElement().satisfies(holding -> {
                        assertThat(holding.value()).isNull();
                        assertThat(holding.rubles()).isNull();
                        assertThat(holding.eligible()).isFalse();
                        assertThat(holding.mapping()).isNull();
                    });
            var ambiguousPage = Jsoup.parse(mvc.perform(get(route).principal(() -> owner).param("date", seven.toString()))
                    .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
            assertThat(ambiguousPage.select("form input[name=instrument][value=DEMOF]")).isEmpty();
            assertThat(ambiguousPage.text()).doesNotContain("Legacy ticker disclosure");

            // A dated nonzero opening explicitly records unitemized assets.
            ledger.saveOpening(owner, id, new InvestmentLedger.Opening(LocalDate.parse("2026-11-01"), 9000));
            var partial = allocation.at(owner, accounts, seven);
            assertThat(partial.incompleteAccounts()).containsExactly("Test portfolio");
            assertThat(partial.holdings()).isEmpty();

            app.getBean(InvestmentStore.class).addAccount(owner, "FX portfolio");
            var fxAccount = store.accounts(owner).stream().filter(a -> a.name().equals("FX portfolio"))
                    .findFirst().orElseThrow();
            var fxAccounts = List.of(fxAccount);
            String foreign = "XX0000000041";
            var foreignTrade = LocalDate.parse("2026-11-25");
            ledger.add(owner, fxAccount.id(),
                    new Entry(0, foreignTrade.toString(), Type.TRANSFER_IN, "", "", "", "1", "RUB", "0"), null);
            ledger.add(owner, fxAccount.id(),
                    new Entry(0, foreignTrade.toString(), Type.BUY, foreign, "1", "1", "", "RUB", "0", "equity"), null);
            when(moex.latest(eq(foreign), any(LocalDate.class), any())).thenReturn(
                    new MarketValuations.Quote(foreign, foreignTrade, "TEST", "USD", BigDecimal.ONE, null, null));
            var missingFx = live.at(owner, fxAccounts, LocalDate.parse("2026-11-26"));
            assertThat(missingFx.unpriced()).isOne();
            assertThat(missingFx.holdings().getFirst().value()).isEqualByComparingTo("1");
            assertThat(missingFx.holdings().getFirst().rubles()).isNull();
            assertThat(live.at(owner, fxAccounts, LocalDate.parse("2026-11-27")).covered())
                    .isEqualByComparingTo("90");
            assertThat(live.at(owner, fxAccounts, LocalDate.parse("2026-12-01")).covered())
                    .isEqualByComparingTo("95");

            // The first report for this ticker is opened after reassignment. Its new ISIN has a real price.
            String replacement = "XX0000000025";
            when(moex.stableInstrumentId("REUSED", seven)).thenReturn(replacement);
            when(moex.latest(eq(replacement), eq(seven), any())).thenReturn(new MarketValuations.Quote(
                    replacement, seven, "TEST", "RUB", new BigDecimal("4000"), null, null));
            ledger.add(owner, fxAccount.id(), new Entry(0, foreignTrade.toString(), Type.BUY,
                    "REUSED", "1", "1", "", "RUB", "0", "fund"), null);
            ledger.add(owner, fxAccount.id(), new Entry(0, foreignTrade.toString(), Type.TRANSFER_IN,
                    "", "", "", "1", "RUB", "0"), null);
            when(moex.latest(eq(foreign), eq(seven), any())).thenReturn(new MarketValuations.Quote(
                    foreign, seven, "TEST", "USD", BigDecimal.ONE, null, null));
            var historical = live.at(owner, fxAccounts, seven);
            assertThat(historical.covered()).isEqualByComparingTo("95");
            assertThat(historical.unpriced()).isOne();
            assertThat(historical.holdings()).filteredOn(h -> "REUSED".equals(h.identifier()))
                    .singleElement().satisfies(holding -> {
                        assertThat(holding.value()).isNull();
                        assertThat(holding.mapping()).isNull();
                    });
            verify(moex).stableInstrumentId("REUSED", foreignTrade);
            verify(moex, never()).stableInstrumentId("REUSED", seven);
            verify(moex, never()).latest(eq(replacement), eq(seven), any());

            // Resolve at save time. The first report runs with no ticker identity available from the provider.
            app.getBean(InvestmentStore.class).addAccount(owner, "Closed position");
            var closedAccount = store.accounts(owner).stream().filter(a -> a.name().equals("Closed position"))
                    .findFirst().orElseThrow();
            var liveMarkets = new MarketValuations(false, new MockEnvironment(), moex);
            var rates = app.getBean(ExchangeRates.class);
            var liveLedger = MockMvcBuilders.standaloneSetup(new InvestmentLedgerController(ledger,
                    app.getBean(InstrumentCatalogue.class), liveMarkets, rates, app.getBean(CurrencyBalances.class),
                    refreshes, app.getBean(InvestmentOverview.class))).build();
            var buyDate = LocalDate.parse("2026-11-26");
            var sellDate = buyDate.plusDays(1);
            when(moex.stableInstrumentId("CLOSED", buyDate)).thenReturn(isin);
            when(moex.latest(eq(isin), eq(sellDate), any())).thenReturn(new MarketValuations.Quote(
                    isin, sellDate, "TEST", "RUB", new BigDecimal("40"), null, null));
            String ledgerRoute = "/investments/2026-11/accounts/" + closedAccount.id() + "/ledger";
            liveLedger.perform(post(ledgerRoute).principal(() -> owner)
                    .param("date", buyDate.toString()).param("type", "BUY").param("instrument", "CLOSED")
                    .param("units", "1").param("unitPrice", "40").param("currency", "RUB"))
                    .andExpect(status().is3xxRedirection());
            when(moex.stableInstrumentId("CLOSED", buyDate)).thenReturn(null);
            liveLedger.perform(post(ledgerRoute).principal(() -> owner)
                    .param("date", sellDate.toString()).param("type", "SELL").param("instrument", isin)
                    .param("units", "1").param("unitPrice", "40").param("currency", "RUB"))
                    .andExpect(status().is3xxRedirection());
            var closed = live.at(owner, List.of(closedAccount), sellDate);
            assertThat(closed.holdings()).isEmpty();
            assertThat(closed.valued()).isEqualByComparingTo("0");
            assertThat(closed.covered()).isEqualByComparingTo("0");
            assertThat(closed.unpriced()).isZero();
        }
    }

    private static void assertBreakdown(Map<String, BigDecimal> actual, Map<String, String> expected) {
        assertThat(actual.keySet()).containsExactlyInAnyOrderElementsOf(expected.keySet());
        expected.forEach((bucket, value) -> assertThat(actual.get(bucket)).isEqualByComparingTo(value));
        assertThat(actual.values().stream().reduce(BigDecimal.ZERO, BigDecimal::add)).isEqualByComparingTo("100");
    }

    @Test
    void rejectsNegativeAndDuplicateWeightsAndOmitsZeroDenominator() {
        assertThatIllegalArgumentException().isThrownBy(() -> ExposureMappings.weights("equity=-1", true));
        assertThatIllegalArgumentException().isThrownBy(() -> ExposureMappings.weights("A=10\nA=5", false));
        assertThatIllegalArgumentException().isThrownBy(() -> ExposureMappings.currencyWeights("USD=80\nEUR=21"));
        assertThatIllegalArgumentException().isThrownBy(() -> ExposureMappings.currencyWeights("USD=-1"));
        assertThat(CapitalAllocation.summarize(List.of(), List.of()).percent(java.math.BigDecimal.ZERO)).isNull();
    }
}
