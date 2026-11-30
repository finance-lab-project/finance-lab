package org.financelab.budget;

import jakarta.servlet.http.HttpServletResponse;
import java.security.Principal;
import java.time.LocalDate;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.server.ResponseStatusException;

@Controller
@RequestMapping("/fire/allocation")
class CapitalAllocationController {
    private final CapitalAllocation allocation;
    private final FireStore store;
    private final ExposureMappings mappings;
    private final BudgetPeriod period;

    CapitalAllocationController(CapitalAllocation allocation, FireStore store, ExposureMappings mappings, BudgetPeriod period) {
        this.allocation = allocation;
        this.store = store;
        this.mappings = mappings;
        this.period = period;
    }

    @GetMapping
    String show(Principal principal, @RequestParam(required = false) LocalDate date, Model model) {
        if (date == null) date = period.todayInMoscow();
        if (date.isAfter(period.todayInMoscow()) || date.getYear() < 1) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        var owner = PilotIdentity.ownerId(principal);
        var selected = store.accounts(owner).stream().filter(FireStore.Account::selected).toList();
        model.addAttribute("selected", selected);
        model.addAttribute("date", date);
        model.addAttribute("today", period.todayInMoscow());
        model.addAttribute("report", allocation.at(owner, selected, date));
        model.addAttribute("types", List.of("unknown", "equity", "bond", "fund", "cash", "other"));
        return "fire-allocation";
    }

    @PostMapping
    String save(Principal principal, @RequestParam LocalDate date, @RequestParam LocalDate effective,
                @RequestParam String instrument, @RequestParam String direct, @RequestParam String source,
                @RequestParam String classes, @RequestParam String factors, Model model, HttpServletResponse response) {
        String key = MoexQuotes.holdingKey(instrument.strip());
        try {
            if (effective.isAfter(date) || effective.getYear() < 1 || date.isAfter(period.todayInMoscow())) {
                throw new IllegalArgumentException();
            }
            mappings.save(PilotIdentity.ownerId(principal), new ExposureMappings.Mapping(key, effective, source,
                    direct, ExposureMappings.weights(classes, true), ExposureMappings.weights(factors, false)));
        } catch (IllegalArgumentException invalid) {
            response.setStatus(HttpStatus.UNPROCESSABLE_CONTENT.value());
            model.addAttribute("invalid", key);
            model.addAttribute("draft", new Draft(effective, direct, source, classes, factors));
            return show(principal, date, model);
        }
        return "redirect:/fire/allocation?date=" + date;
    }

    record Draft(LocalDate effective, String direct, String source, String classes, String factors) {}
}
