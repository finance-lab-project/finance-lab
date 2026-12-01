package org.financelab.budget;

import java.util.List;
import java.util.Locale;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

@Component
class InstrumentCatalogue {
    record Instrument(String ticker, String isin, String name, String type) {}

    private static final List<Instrument> DEMO = List.of(
            new Instrument("DEMO", "XX0000000017", "Синтетический Север", "ledger.equity"),
            new Instrument("DEMO", "XX0000000025", "Синтетический Север 01", "ledger.bond"),
            new Instrument("DEMOF", "XX0000000033", "Синтетический Индекс", "ledger.fund"));

    private final boolean synthetic;

    InstrumentCatalogue(@Value("${budget.instrument-catalogue.synthetic:false}") boolean synthetic) {
        this.synthetic = synthetic;
    }

    List<Instrument> search(String query) {
        if (!synthetic) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
        }
        String term = query.strip().toLowerCase(Locale.ROOT);
        if (term.isEmpty() || term.length() > 120) return List.of();
        return DEMO.stream().filter(instrument -> contains(instrument.ticker(), term)
                || contains(instrument.isin(), term) || contains(instrument.name(), term))
                .map(instrument -> new Instrument(instrument.ticker(), instrument.isin(), instrument.name(),
                        InterfaceLanguage.text(instrument.type()))).toList();
    }

    static String syntheticInstrumentId(String identifier) {
        if (MoexQuotes.isIsin(identifier)) return identifier;
        var matches = DEMO.stream().filter(instrument -> instrument.ticker().equals(identifier)).toList();
        if (matches.isEmpty()) return null;
        return matches.size() == 1 ? matches.getFirst().isin() : identifier;
    }

    private static boolean contains(String value, String term) {
        return value.toLowerCase(Locale.ROOT).contains(term);
    }
}
