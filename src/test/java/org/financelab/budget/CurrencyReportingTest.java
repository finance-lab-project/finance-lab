package org.financelab.budget;

import java.math.BigDecimal;
import java.nio.file.Path;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.List;
import org.jsoup.Jsoup;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.mock.web.MockServletContext;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.support.GenericWebApplicationContext;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class CurrencyReportingTest {
    @TempDir Path directory;

    @Test
    void savedClosingAndDatedLedgerValueAppearIndependentlyInInvestmentsAndFire() throws Exception {
        try (var app = start()) {
            var mvc = MockMvcBuilders.webAppContextSetup(app).build();
            var investments = app.getBean(InvestmentStore.class);
            investments.addAccount("owner-a", "FX account");
            long account = investments.read("owner-a", YearMonth.of(2026, 11)).getLast().id();
            String investmentPath = "/investments/2026-11";
            String accountPath = investmentPath + "/accounts/" + account;
            String ledgerPath = accountPath + "/ledger";

            mvc.perform(post(accountPath).principal(() -> "owner-a")
                    .param("closingValue-USD", "100.00").param("creditedIncome", "0")).andExpect(status().isFound());
            mvc.perform(post(ledgerPath).principal(() -> "owner-a").param("date", "2026-11-27")
                    .param("type", "TRANSFER_IN").param("currency", "USD").param("amount", "100"))
                    .andExpect(status().isFound());
            mvc.perform(post(ledgerPath).principal(() -> "owner-a").param("date", "2026-11-27")
                    .param("type", "BUY").param("currency", "USD").param("instrument", "FXDEMO")
                    .param("units", "2").param("unitPrice", "50")).andExpect(status().isFound());

            mvc.perform(post("/fire/accounts").principal(() -> "owner-a").param("accountIds", Long.toString(account)))
                    .andExpect(status().isFound());
            for (String path : new String[]{investmentPath, "/fire"}) {
                var document = Jsoup.parse(mvc.perform(get(path).principal(() -> "owner-a")).andExpect(status().isOk())
                        .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
                var valuation = path.equals("/fire") ? document.expectFirst(".account-valuations")
                        : document.expectFirst("#account-" + account + " .account-valuations");
                assertThat(valuation.expectFirst("[data-closing-rub]").text()).isEqualTo("9 000 ₽");
                assertThat(valuation.expectFirst("[data-market-rub]").text()).isEqualTo("10 800 ₽");
                assertThat(valuation.select("dt").eachText()).allMatch(text -> text.endsWith("2026-11-30"));
            }

            mvc.perform(post(ledgerPath).principal(() -> "owner-a").param("date", "2026-11-27")
                    .param("type", "BUY").param("currency", "USD").param("instrument", "NOQUOTE")
                    .param("units", "1").param("unitPrice", "1")).andExpect(status().isFound());
            var incomplete = Jsoup.parse(mvc.perform(get("/fire").principal(() -> "owner-a"))
                    .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
            assertThat(incomplete.expectFirst("[data-closing-rub]").text()).isEqualTo("9 000 ₽");
            assertThat(incomplete.expectFirst("[data-market-rub]").text()).contains("NOQUOTE");
        }
    }

    @Test
    void afterRolloverMarketValuesShareMonthEndWhileClosingSnapshotsKeepTheirOwnDatesAndFx() throws Exception {
        try (var app = start()) {
            var mvc = MockMvcBuilders.webAppContextSetup(app).build();
            var store = app.getBean(InvestmentStore.class);
            var ledger = app.getBean(InvestmentLedger.class);
            var month = YearMonth.of(2026, 11);
            var firstDate = month.atDay(15);
            var secondDate = month.atDay(27);
            store.addAccount("owner-a", "Earlier closing");
            store.addAccount("owner-a", "Later closing");
            var accounts = store.read("owner-a", month);
            long a = accounts.stream().filter(item -> item.name().equals("Earlier closing")).findFirst().orElseThrow().id();
            long b = accounts.stream().filter(item -> item.name().equals("Later closing")).findFirst().orElseThrow().id();
            var figures = new InvestmentStore.Figures(0, 0);
            store.saveMonth("owner-a", a, month, figures, firstDate, List.of(new ExchangeRates.Part("USD",
                    new BigDecimal("100"), new ExchangeRates.Rate(new BigDecimal("80"), firstDate, "Saved USD"))));
            store.saveMonth("owner-a", b, month, figures, secondDate, List.of(new ExchangeRates.Part("EUR",
                    new BigDecimal("50"), new ExchangeRates.Rate(new BigDecimal("95"), secondDate, "Saved EUR"))));
            ledger.add("owner-a", a, new InvestmentLedger.Entry(0, "2026-11-15", InvestmentLedger.Type.TRANSFER_IN,
                    "", "", "", "100", "USD", ""), null);
            ledger.add("owner-a", a, new InvestmentLedger.Entry(0, "2026-11-29", InvestmentLedger.Type.BUY,
                    "FXDEMO", "2", "50", "", "USD", ""), null);
            ledger.add("owner-a", b, new InvestmentLedger.Entry(0, "2026-11-28", InvestmentLedger.Type.TRANSFER_IN,
                    "", "", "", "50", "EUR", ""), null);
            ledger.add("owner-a", b, new InvestmentLedger.Entry(0, "2026-12-01", InvestmentLedger.Type.TRANSFER_IN,
                    "", "", "", "1000", "EUR", ""), null);
            mvc.perform(post("/fire/accounts").principal(() -> "owner-a")
                    .param("accountIds", Long.toString(a), Long.toString(b))).andExpect(status().isFound());

            for (String path : List.of("/investments/2026-11", "/fire")) {
                var page = Jsoup.parse(mvc.perform(get(path).principal(() -> "owner-a")).andExpect(status().isOk())
                        .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
                boolean fire = path.equals("/fire");
                var total = page.expectFirst(fire ? "#fire-market-capital" : "#market-portfolio-value");
                assertThat(total.previousElementSibling().text()).endsWith("2026-11-30");
                assertThat(total.text()).isEqualTo("15 800 ₽");
                assertThat(page.expectFirst(fire ? "#fire-capital" : "#portfolio-value").text()).isEqualTo("12 750 ₽");
                var earlier = fire ? page.expectFirst("#fire-accounts-form input[value=" + a + "]").parent().parent()
                        : page.expectFirst("#account-" + a);
                var later = fire ? page.expectFirst("#fire-accounts-form input[value=" + b + "]").parent().parent()
                        : page.expectFirst("#account-" + b);
                assertThat(earlier.select(".account-valuations dt").eachText()).containsExactly(
                        "Остаток на конец месяца · 2026-11-15", "Рыночная стоимость по операциям · 2026-11-30");
                assertThat(later.select(".account-valuations dt").eachText()).containsExactly(
                        "Остаток на конец месяца · 2026-11-27", "Рыночная стоимость по операциям · 2026-11-30");
                assertThat(earlier.expectFirst("[data-closing-rub]").text()).isEqualTo("8 000 ₽");
                assertThat(later.expectFirst("[data-closing-rub]").text()).isEqualTo("4 750 ₽");
                assertThat(earlier.expectFirst("[data-market-rub]").text()).isEqualTo("10 800 ₽");
                assertThat(later.expectFirst("[data-market-rub]").text()).isEqualTo("5 000 ₽");
            }
        }
    }

    @Test
    void stockSourceKeepsItsSuccessfulSnapshotAcrossReloadAndNextDayFailure() throws Exception {
        var first = Clock.fixed(Instant.parse("2026-11-28T20:59:00Z"), ZoneOffset.UTC);
        long account;
        StockRefreshes.Saved success;
        var trade = new InvestmentLedger.Entry(0, "2026-11-27", InvestmentLedger.Type.BUY,
                "XX0000000017", "2", "100", "", "RUB", "");
        try (var app = start()) {
            var store = app.getBean(InvestmentStore.class);
            store.addAccount("owner-a", "Stock snapshot");
            account = store.read("owner-a", YearMonth.of(2026, 11)).getLast().id();
            var stocks = app.getBean(StockRefreshes.class);
            assertThat(stocks.saved(account).succeededAt()).isNull();
            success = stocks.refresh(account, List.of(trade), first);
            assertThat(success.succeededAt()).isEqualTo(first.instant().toString());
            assertThat(success.positions()).contains("2026-11-27", "DEMO-S", "240");
        }
        try (var app = start()) {
            var stocks = app.getBean(StockRefreshes.class);
            assertThat(stocks.saved(account)).isEqualTo(success);
            var missing = new InvestmentLedger.Entry(0, "2026-11-29", InvestmentLedger.Type.BUY,
                    "NOQUOTE", "1", "10", "", "RUB", "");
            var next = Clock.fixed(Instant.parse("2026-11-29T20:59:00Z"), ZoneOffset.UTC);
            assertThatThrownBy(() -> stocks.refresh(account, List.of(trade, missing), next))
                    .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
            String path = "/investments/2026-11/accounts/" + account + "/ledger";
            var mvc = MockMvcBuilders.webAppContextSetup(app).build();
            var page = Jsoup.parse(mvc.perform(get(path).principal(() -> "owner-a")).andExpect(status().isOk())
                    .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
            var panel = page.expectFirst("#market-valuations");
            assertThat(panel.attr("data-succeeded-at")).isEqualTo(success.succeededAt());
            assertThat(panel.attr("data-quotes")).isEqualTo(success.positions());
            assertThat(panel.attr("data-failed")).isEqualTo("true");
            mvc.perform(get(path).principal(() -> "owner-b")).andExpect(status().isNotFound());
            mvc.perform(post(path + "/valuations").principal(() -> "owner-b")).andExpect(status().isNotFound());
        }
    }

    @Test
    void budgetsConsolidateByMonthAndYearAndRetainOriginalsWhenRatesAreMissing() throws Exception {
        try (var app = start()) {
            var mvc = MockMvcBuilders.webAppContextSetup(app).build();
            for (String month : new String[]{"2026-11", "2026-10"}) {
                mvc.perform(post("/months/" + month).principal(() -> "owner-a")
                        .param("revision", "0").param("planRevision", "0")
                        .param("income", "0").param("contributions", "0")
                        .param("income-USD", "100").param("income-EUR", "50"))
                        .andExpect(status().isFound());
                var page = Jsoup.parse(mvc.perform(get("/months/" + month).principal(() -> "owner-a"))
                        .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
                assertThat(page.expectFirst("#actual-income").text()).contains("100 USD", "50 EUR",
                        month.endsWith("11") ? "14 000 ₽" : "Неполный итог в ₽");
            }
            var annual = Jsoup.parse(mvc.perform(get("/years/2026").principal(() -> "owner-a"))
                    .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
            assertThat(annual.expectFirst("#year-income").text()).contains("Неполный итог в ₽", "200 USD", "100 EUR");
        }
    }

    @Test
    void fxRefreshPageKeepsTheDisplayedRateAndSuccessTimeAfterAnUnsuccessfulAttempt() throws Exception {
        try (var app = start()) {
            var mvc = MockMvcBuilders.webAppContextSetup(app).build();
            var fresh = Jsoup.parse(mvc.perform(get("/exchange-rates").principal(() -> "owner-a")
                            .param("date", "2026-11-29")).andExpect(status().isOk())
                    .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
            assertThat(fresh.expectFirst("#fx-no-success").text()).contains("Обновлений ещё не было");
            assertThat(fresh.expectFirst("input[name=date]").val()).isEqualTo("2026-11-29");

            mvc.perform(post("/exchange-rates").principal(() -> "owner-a").param("date", "2026-11-29"))
                    .andExpect(status().isFound());
            var successful = Jsoup.parse(mvc.perform(get("/exchange-rates").principal(() -> "owner-a")
                            .param("date", "2026-11-29")).andExpect(status().isOk())
                    .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
            assertThat(successful.expectFirst("#fx-usd").text()).contains("90 ₽", "2026-11-27");
            var result = mvc.perform(post("/exchange-rates").principal(() -> "owner-a")
                            .param("date", "2026-11-26").param("displayedDate", "2026-11-29"))
                    .andExpect(status().isFound()).andReturn();
            assertThat(result.getResponse().getRedirectedUrl()).isEqualTo("/exchange-rates?date=2026-11-29");

            var failed = Jsoup.parse(mvc.perform(get(result.getResponse().getRedirectedUrl()).principal(() -> "owner-a")
                            .flashAttrs(result.getFlashMap())).andExpect(status().isOk())
                    .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
            assertThat(failed.expectFirst("[role=status]").text()).contains("Не удалось обновить курсы за 2026-11-26");
            assertThat(failed.expectFirst("#fx-success").attr("datetime"))
                    .isEqualTo(successful.expectFirst("#fx-success").attr("datetime"));
            assertThat(failed.expectFirst("#fx-usd").text()).isEqualTo(successful.expectFirst("#fx-usd").text());
        }
    }

    private GenericWebApplicationContext start() {
        return (GenericWebApplicationContext) new SpringApplicationBuilder(FinanceLabApplication.class).profiles("fixture")
                .contextFactory(webType -> new GenericWebApplicationContext(new MockServletContext()))
                .run("--spring.datasource.url=jdbc:sqlite:" + directory.resolve("reporting.sqlite"),
                        "--budget.owner-a-password=fixture-owner-a", "--budget.owner-b-password=fixture-owner-b",
                        "--budget.current-month=2027-03", "--budget.instrument-catalogue.synthetic=true",
                        "--spring.main.banner-mode=off", "--logging.level.root=WARN");
    }
}
