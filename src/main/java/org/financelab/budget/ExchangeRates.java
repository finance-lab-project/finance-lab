package org.financelab.budget;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeFormatterBuilder;
import java.time.format.ResolverStyle;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.parsers.ParserConfigurationException;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.w3c.dom.Element;
import org.xml.sax.SAXException;

@Service
class ExchangeRates {
    static final List<String> FOREIGN = List.of("USD", "EUR");
    private static final DateTimeFormatter CBR_DATE = DateTimeFormatter.ofPattern("dd.MM.uuuu").withResolverStyle(ResolverStyle.STRICT);
    private static final DateTimeFormatter SAVED_TIME = new DateTimeFormatterBuilder().appendInstant(9).toFormatter();
    private final JdbcClient jdbc;
    private final boolean demo;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).build();

    record Rate(BigDecimal rublesPerUnit, LocalDate effectiveDate, String source) {
        BigDecimal convert(BigDecimal value) {
            return value.multiply(rublesPerUnit);
        }

        public String details() {
            return rublesPerUnit.stripTrailingZeros().toPlainString() + " ₽ · " + source + " · " + effectiveDate;
        }
    }

    record Publication(LocalDate date, BigDecimal usd, BigDecimal eur) {}
    record Refresh(LocalDate effectiveDate, Instant time) {}
    record Part(String currency, BigDecimal amount, Rate rate) {
        BigDecimal rubles() {
            if (amount.signum() == 0) return BigDecimal.ZERO;
            return rate == null ? null : rate.convert(amount);
        }
    }

    ExchangeRates(JdbcClient jdbc, Environment environment) {
        this.jdbc = jdbc;
        this.demo = environment.acceptsProfiles(Profiles.of("demo", "fixture"));
    }

    String source() { return demo ? "Синтетические данные ЦБ РФ" : "ЦБ РФ"; }

    Rate applicable(String currency, LocalDate date) {
        if ("RUB".equals(currency)) return new Rate(BigDecimal.ONE, date, "RUB");
        if (!FOREIGN.contains(currency)) return null;
        if (demo) {
            Publication publication = synthetic(date);
            return publication == null ? null : new Rate(
                    "USD".equals(currency) ? publication.usd() : publication.eur(), publication.date(), source());
        }
        return jdbc.sql("SELECT * FROM fx_publication WHERE effective_date <= ? ORDER BY effective_date DESC LIMIT 1")
                .param(date.toString()).query((rs, i) -> new Rate(new BigDecimal(rs.getString(currency)),
                        LocalDate.parse(rs.getString("effective_date")), source())).optional().orElse(null);
    }

    Refresh lastSuccess() {
        return jdbc.sql("SELECT effective_date, refreshed_at FROM fx_refresh ORDER BY refreshed_at DESC LIMIT 1")
                .query((rs, i) -> new Refresh(LocalDate.parse(rs.getString(1)), Instant.parse(rs.getString(2))))
                .optional().orElse(null);
    }

    @Transactional
    public boolean refresh(LocalDate date, Clock clock) {
        Publication publication;
        try {
            publication = demo ? synthetic(date) : fetch(date);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            return false;
        } catch (IOException | SAXException | ParserConfigurationException | RuntimeException unavailable) {
            return false;
        }
        if (publication == null || publication.date().isAfter(date)) return false;
        jdbc.sql("""
                INSERT INTO fx_publication VALUES (?, ?, ?)
                ON CONFLICT (effective_date) DO UPDATE SET usd = excluded.usd, eur = excluded.eur
                """).params(publication.date().toString(), publication.usd().toPlainString(), publication.eur().toPlainString()).update();
        jdbc.sql("""
                INSERT INTO fx_refresh VALUES (?, ?, ?)
                ON CONFLICT (requested_date) DO UPDATE SET effective_date = excluded.effective_date,
                    refreshed_at = excluded.refreshed_at
                """).params(date.toString(), publication.date().toString(), SAVED_TIME.format(clock.instant())).update();
        return true;
    }

    private Publication fetch(LocalDate date)
            throws IOException, InterruptedException, SAXException, ParserConfigurationException {
        String requested = date.format(DateTimeFormatter.ofPattern("dd/MM/uuuu"));
        var request = HttpRequest.newBuilder(URI.create("https://www.cbr.ru/scripts/XML_daily.asp?date_req=" + requested))
                .timeout(Duration.ofSeconds(6)).build();
        var response = http.send(request, HttpResponse.BodyHandlers.ofByteArray());
        if (response.statusCode() != 200) throw new IOException("CBR HTTP " + response.statusCode());
        return parse(response.body());
    }

    static Publication parse(byte[] xml) throws IOException, SAXException, ParserConfigurationException {
        var factory = DocumentBuilderFactory.newInstance();
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
        factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        var root = factory.newDocumentBuilder().parse(new ByteArrayInputStream(xml)).getDocumentElement();
        LocalDate date = LocalDate.parse(root.getAttribute("Date"), CBR_DATE);
        Map<String, BigDecimal> values = new LinkedHashMap<>();
        var rates = root.getElementsByTagName("Valute");
        for (int i = 0; i < rates.getLength(); i++) {
            var rate = (Element) rates.item(i);
            String currency = child(rate, "CharCode");
            if (!FOREIGN.contains(currency)) continue;
            BigDecimal nominal = decimal(child(rate, "Nominal"), 0);
            BigDecimal value = decimal(child(rate, "Value"), 12);
            if (nominal.signum() == 0 || value.signum() == 0) throw new IOException("Invalid CBR rate");
            values.put(currency, value.divide(nominal, MathContext.DECIMAL128));
        }
        if (values.size() != FOREIGN.size()) throw new IOException("Missing CBR rates");
        return new Publication(date, values.get("USD"), values.get("EUR"));
    }

    private static String child(Element node, String tag) {
        return node.getElementsByTagName(tag).item(0).getTextContent();
    }

    private static Publication synthetic(LocalDate date) {
        LocalDate first = LocalDate.of(2026, 11, 27);
        LocalDate second = LocalDate.of(2026, 12, 1);
        if (date.isBefore(first)) return null;
        return date.isBefore(second)
                ? new Publication(first, new BigDecimal("90"), new BigDecimal("100"))
                : new Publication(second, new BigDecimal("95"), new BigDecimal("105"));
    }

    static BigDecimal decimal(String input, int scale) {
        String value = input.strip().replace(',', '.');
        if (!value.matches("[0-9]{1,18}(\\.[0-9]+)?")) throw new IllegalArgumentException("Проверьте сумму или курс.");
        BigDecimal parsed = new BigDecimal(value);
        if (parsed.scale() > scale) throw new IllegalArgumentException("Слишком много знаков после запятой.");
        return parsed;
    }

    static BigDecimal amount(String input) {
        String raw = input.strip().replace('−', '-');
        return raw.startsWith("-") ? decimal(raw.substring(1), 2).negate() : decimal(raw, 2);
    }

    static BigDecimal money(BigDecimal value) { return value.setScale(2, RoundingMode.HALF_UP); }
}
