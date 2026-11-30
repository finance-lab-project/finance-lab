package org.financelab.budget;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class ExposureMappings {
    static final Set<String> CLASSES = Set.of("cash", "equity", "bond", "fund", "other");
    private final JdbcClient jdbc;

    ExposureMappings(JdbcClient jdbc) { this.jdbc = jdbc; }

    record Mapping(String instrument, LocalDate effective, String source, String direct,
                   Map<String, BigDecimal> classes, Map<String, BigDecimal> factors) {
        public String classText() { return format(classes); }
        public String factorText() { return format(factors); }
    }

    Map<String, Mapping> at(String owner, LocalDate date) {
        var result = new LinkedHashMap<String, Mapping>();
        jdbc.sql("""
                SELECT m.* FROM fire_exposure_mapping m
                JOIN (SELECT instrument, max(effective) AS effective FROM fire_exposure_mapping
                      WHERE owner = ? AND effective <= ? GROUP BY instrument) latest USING (instrument, effective)
                WHERE m.owner = ?
                """).params(owner, date.toString(), owner).query((rs, row) -> new Mapping(
                        rs.getString("instrument"), LocalDate.parse(rs.getString("effective")), rs.getString("source"),
                        rs.getString("direct"), weights(rs.getString("classes"), true), weights(rs.getString("factors"), false)))
                .list().forEach(mapping -> result.put(mapping.instrument(), mapping));
        return result;
    }

    void save(String owner, Mapping mapping) {
        if (mapping.instrument().isBlank() || mapping.instrument().length() > 120
                || mapping.source().isBlank() || mapping.source().length() > 300
                || !(CLASSES.contains(mapping.direct()) || mapping.direct().equals("unknown"))
                || (!mapping.classes().isEmpty() && !mapping.direct().equals("fund"))) {
            throw new IllegalArgumentException();
        }
        jdbc.sql("""
                INSERT INTO fire_exposure_mapping (owner, instrument, effective, source, direct, classes, factors)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(owner, instrument, effective) DO UPDATE SET source=excluded.source, direct=excluded.direct,
                    classes=excluded.classes, factors=excluded.factors
                """).params(owner, mapping.instrument(), mapping.effective().toString(), mapping.source().strip(),
                        mapping.direct(), mapping.classText(), mapping.factorText()).update();
    }

    static Map<String, BigDecimal> weights(String text, boolean assetClasses) {
        if (text.length() > 8000) throw new IllegalArgumentException();
        var values = new LinkedHashMap<String, BigDecimal>();
        var total = BigDecimal.ZERO;
        for (String raw : text.lines().toList()) {
            if (raw.isBlank()) continue;
            var fields = raw.split("=", -1);
            if (fields.length != 2) throw new IllegalArgumentException();
            String key = fields[0].strip();
            String percent = fields[1].strip().replace(',', '.');
            if (key.isEmpty() || key.length() > 80 || key.equalsIgnoreCase("unknown")
                    || (assetClasses && !CLASSES.contains(key)) || !percent.matches("[0-9]{1,3}([.][0-9]{1,6})?")) {
                throw new IllegalArgumentException();
            }
            var value = new BigDecimal(percent);
            if (values.putIfAbsent(key, value) != null) throw new IllegalArgumentException();
            total = total.add(value);
        }
        if (total.compareTo(BigDecimal.valueOf(100)) > 0) throw new IllegalArgumentException();
        return values;
    }

    private static String format(Map<String, BigDecimal> weights) {
        return weights.entrySet().stream().map(entry -> entry.getKey() + "=" + entry.getValue().toPlainString())
                .collect(Collectors.joining("\n"));
    }
}
