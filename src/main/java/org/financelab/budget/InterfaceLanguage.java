package org.financelab.budget;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.net.URI;
import java.security.Principal;
import java.text.MessageFormat;
import java.time.Duration;
import java.util.Locale;
import java.util.ResourceBundle;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.LocaleResolver;
import org.springframework.web.util.WebUtils;

@Configuration(proxyBeanMethods = false)
@RestController
class InterfaceLanguage {
    static final Locale RUSSIAN = Locale.forLanguageTag("ru");
    private static final String REQUEST_LOCALE = InterfaceLanguage.class.getName() + ".locale";
    private static final String COOKIE = "budget-language";
    private final JdbcClient jdbc;

    InterfaceLanguage(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Bean
    LocaleResolver localeResolver() {
        return new LocaleResolver() {
            @Override
            public Locale resolveLocale(HttpServletRequest request) {
                if (request.getAttribute(REQUEST_LOCALE) instanceof Locale locale) return locale;
                var cookie = WebUtils.getCookie(request, COOKIE);
                String guest = cookie == null ? "ru" : cookie.getValue();
                Principal owner = request.getUserPrincipal();
                String language = owner == null ? guest : jdbc.sql(
                        "SELECT language FROM account_preferences WHERE owner = :owner")
                        .param("owner", PilotIdentity.ownerId(owner)).query(String.class).optional().orElse(guest);
                Locale locale = "en".equals(language) ? Locale.ENGLISH : RUSSIAN;
                request.setAttribute(REQUEST_LOCALE, locale);
                return locale;
            }

            @Override
            public void setLocale(HttpServletRequest request, HttpServletResponse response, Locale locale) {
                throw new UnsupportedOperationException("Use the interface language form");
            }
        };
    }

    @PostMapping("/language")
    ResponseEntity<Void> select(@RequestParam String language, @RequestParam String screen,
                                HttpServletRequest request, Principal owner) {
        if (!"en".equals(language) && !"ru".equals(language)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        URI destination = screen(screen);
        if (owner != null) {
            jdbc.sql("""
                    INSERT INTO account_preferences (owner, language) VALUES (:owner, :language)
                    ON CONFLICT (owner) DO UPDATE SET language = excluded.language
                    """).param("owner", PilotIdentity.ownerId(owner)).param("language", language).update();
        }
        String cookie = ResponseCookie.from(COOKIE, language).path("/")
                .httpOnly(true).secure(request.isSecure()).sameSite("Lax")
                .maxAge(Duration.ofDays(365)).build().toString();
        return ResponseEntity.status(HttpStatus.SEE_OTHER).location(destination)
                .header("Set-Cookie", cookie).build();
    }

    private static URI screen(String value) {
        try {
            URI uri = URI.create(value);
            if (!uri.isAbsolute() && uri.getRawAuthority() == null && uri.getRawPath().matches(
                    "/(?:login|settings|fire|(?:months|history|years|investments)(?:/[0-9-]+)?)?")) {
                return uri;
            }
        } catch (IllegalArgumentException ignored) {
            // Fall back to the budget homepage for malformed destinations.
        }
        return URI.create("/");
    }

    public String currentScreen(String fallback) {
        var attributes = (ServletRequestAttributes) RequestContextHolder.currentRequestAttributes();
        HttpServletRequest request = attributes.getRequest();
        if (!"GET".equals(request.getMethod())) return fallback;
        String query = request.getQueryString();
        return request.getRequestURI() + (query == null ? "" : "?" + query);
    }

    static Locale current() {
        var context = LocaleContextHolder.getLocaleContext();
        return context != null && Locale.ENGLISH.getLanguage().equals(LocaleContextHolder.getLocale().getLanguage())
                ? Locale.ENGLISH : RUSSIAN;
    }

    static String text(String key, Object... arguments) {
        Locale locale = current();
        String pattern = ResourceBundle.getBundle("messages", locale,
                ResourceBundle.Control.getNoFallbackControl(ResourceBundle.Control.FORMAT_PROPERTIES)).getString(key);
        return arguments.length == 0 ? pattern : new MessageFormat(pattern, locale).format(arguments);
    }
}
