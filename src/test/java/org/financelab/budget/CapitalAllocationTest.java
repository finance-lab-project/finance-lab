package org.financelab.budget;

import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import org.financelab.budget.InvestmentLedger.Entry;
import org.financelab.budget.InvestmentLedger.Type;
import org.jsoup.Jsoup;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.mock.web.MockServletContext;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.support.GenericWebApplicationContext;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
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
            ledger.add(owner, id, new Entry(0, "2026-11-25", Type.BUY, isin, "1", "40", "", "RUB", "0"), null);
            LocalDate seven = LocalDate.parse("2026-12-04");
            var initial = allocation.at(owner, accounts, seven);
            assertThat(initial.covered()).isEqualByComparingTo("100");
            assertThat(initial.ownership().get("fund")).isEqualByComparingTo("40");
            assertThat(initial.lookThrough().get("unknown")).isEqualByComparingTo("40");

            var beforeQuote = allocation.at(owner, accounts, LocalDate.parse("2026-11-26"));
            assertThat(beforeQuote.valued()).isEqualByComparingTo("60");
            assertThat(beforeQuote.unpriced()).isOne();

            String route = "/fire/allocation";
            mvc.perform(post(route).principal(() -> owner).param("instrument", isin).param("date", seven.toString())
                    .param("effective", "2026-12-01").param("direct", "fund").param("source", "Synthetic fund disclosure")
                    .param("classes", "equity=75\nbond=25").param("factors", "Energy=60")).andExpect(status().is3xxRedirection());
            var mapped = allocation.at(owner, accounts, seven);
            assertThat(mapped.lookThrough().get("cash")).isEqualByComparingTo("60");
            assertThat(mapped.lookThrough().get("equity")).isEqualByComparingTo("30");
            assertThat(mapped.lookThrough().get("bond")).isEqualByComparingTo("10");
            assertThat(mapped.factors().get("Energy")).isEqualByComparingTo("24");
            assertThat(mapped.currencies().get("RUB")).isEqualByComparingTo("100");
            assertThat(allocation.at(owner, accounts, LocalDate.parse("2026-11-30")).lookThrough().get("unknown"))
                    .isEqualByComparingTo("40");
            assertThat(app.getBean(ExposureMappings.class).at("owner-b", seven)).isEmpty();

            var page = Jsoup.parse(mvc.perform(get(route).principal(() -> owner).param("date", seven.toString()))
                    .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
            assertThat(page.text()).contains("Synthetic fund disclosure", "Energy");
            assertThat(page.select("form textarea[name=classes]").text()).contains("equity=75");
            mvc.perform(post(route).principal(() -> owner).param("instrument", isin).param("date", seven.toString())
                    .param("effective", "2026-12-01").param("direct", "fund").param("source", "Invalid")
                    .param("classes", "equity=75\nbond=26").param("factors", "")).andExpect(status().is(422));
            assertThat(allocation.at(owner, accounts, seven).lookThrough().get("equity")).isEqualByComparingTo("30");
            mvc.perform(post(route).principal(() -> "owner-b").param("instrument", isin).param("date", seven.toString())
                    .param("effective", "2026-12-01").param("direct", "fund").param("source", "Other owner")
                    .param("classes", "").param("factors", "")).andExpect(status().isNotFound());
            mvc.perform(post(route).principal(() -> owner).param("instrument", isin).param("date", seven.toString())
                    .param("effective", "2026-12-01").param("direct", "bond").param("source", "Wrong class")
                    .param("classes", "").param("factors", "")).andExpect(status().is(422));
            var eight = allocation.at(owner, accounts, seven.plusDays(1));
            assertThat(eight.valued()).isEqualByComparingTo("100");
            assertThat(eight.covered()).isEqualByComparingTo("60");
            assertThat(eight.excluded()).isOne();

            // A legacy monthly balance may include assets acquired before recorded trades.
            app.getBean(InvestmentStore.class).saveMonth(owner, id, java.time.YearMonth.of(2026, 10),
                    new InvestmentStore.Figures(9000, 0));
            var partial = allocation.at(owner, accounts, seven);
            assertThat(partial.incompleteAccounts()).containsExactly("Test portfolio");
            assertThat(partial.holdings()).isEmpty();
        }
    }

    @Test
    void rejectsNegativeAndDuplicateWeightsAndOmitsZeroDenominator() {
        assertThatIllegalArgumentException().isThrownBy(() -> ExposureMappings.weights("equity=-1", true));
        assertThatIllegalArgumentException().isThrownBy(() -> ExposureMappings.weights("A=10\nA=5", false));
        assertThat(CapitalAllocation.summarize(List.of(), List.of()).percent(java.math.BigDecimal.ZERO)).isNull();
    }
}
