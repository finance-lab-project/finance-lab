package org.financelab.budget;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.mock.web.MockServletContext;
import org.springframework.web.context.support.GenericWebApplicationContext;

import static org.assertj.core.api.Assertions.assertThat;

class ExchangeRatesTest {
    @TempDir Path directory;

    @Test
    void normalizesCbrNominalAndRetainsThePublicationDate() throws Exception {
        var publication = ExchangeRates.parse("""
                <ValCurs Date="27.11.2026">
                    <Valute><CharCode>USD</CharCode><Nominal>100</Nominal><Value>9000,0000</Value></Valute>
                    <Valute><CharCode>EUR</CharCode><Nominal>10</Nominal><Value>1000,0000</Value></Valute>
                </ValCurs>
                """.getBytes(StandardCharsets.UTF_8));
        assertThat(publication.date()).isEqualTo(LocalDate.parse("2026-11-27"));
        assertThat(publication.usd()).isEqualByComparingTo("90");
        assertThat(publication.eur()).isEqualByComparingTo("100");
    }

    @Test
    void failedRefreshOnTheNextClockDayRetainsTheSuccessfulTimestampAndHolidayRate() {
        try (var app = new SpringApplicationBuilder(FinanceLabApplication.class).profiles("fixture")
                .contextFactory(webType -> new GenericWebApplicationContext(new MockServletContext()))
                .run("--spring.datasource.url=jdbc:sqlite:" + directory.resolve("rates.sqlite"),
                        "--budget.owner-a-password=fixture-owner-a", "--budget.owner-b-password=fixture-owner-b",
                        "--spring.main.banner-mode=off", "--logging.level.root=WARN")) {
            var rates = app.getBean(ExchangeRates.class);
            var first = Clock.fixed(Instant.parse("2026-11-29T10:00:00Z"), ZoneOffset.UTC);
            var next = Clock.fixed(Instant.parse("2026-11-30T10:00:00Z"), ZoneOffset.UTC);
            var holiday = LocalDate.parse("2026-11-29");
            assertThat(rates.lastSuccess()).isNull();
            assertThat(rates.refresh(holiday, first)).isTrue();
            var success = rates.lastSuccess();
            assertThat(success.time()).isEqualTo(first.instant());
            assertThat(success.effectiveDate()).isEqualTo(LocalDate.parse("2026-11-27"));
            assertThat(rates.applicable("USD", holiday).convert(new BigDecimal("100.23")))
                    .isEqualByComparingTo("9020.70");

            LocalDate tooEarly = LocalDate.parse("2026-11-26");
            assertThat(rates.refresh(tooEarly, next)).isFalse();
            assertThat(rates.lastSuccess()).isEqualTo(success);
            assertThat(rates.applicable("USD", tooEarly)).isNull();
            assertThat(rates.applicable("USD", holiday).rublesPerUnit()).isEqualByComparingTo("90");
            assertThat(rates.applicable("USD", LocalDate.parse("2026-12-01")).rublesPerUnit())
                    .isEqualByComparingTo("95");
        }
    }
}
