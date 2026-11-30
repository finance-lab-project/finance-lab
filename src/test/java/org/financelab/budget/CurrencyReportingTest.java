package org.financelab.budget;

import java.nio.file.Path;
import java.nio.charset.StandardCharsets;
import java.time.YearMonth;
import org.jsoup.Jsoup;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.mock.web.MockServletContext;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.support.GenericWebApplicationContext;

import static org.assertj.core.api.Assertions.assertThat;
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
