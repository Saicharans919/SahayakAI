package in.sahayakai.telugusupportcheck;

import java.util.IllformedLocaleException;
import java.util.List;
import java.util.Locale;

enum TeluguStatus {
    INSTALLED, PENDING, NOT_INSTALLED, OTHER_LOCALES, UNSUPPORTED, NO_LOCAL_SERVICE,
    UNKNOWN, UNKNOWN_PERMISSION, UNKNOWN_TIMEOUT;

    static final String TARGET = "te-IN";

    static TeluguStatus fromReport(
            List<String> installed, List<String> pending, List<String> supported, List<String> online) {
        if (!validTags(installed) || !validTags(pending) || !validTags(supported)
                || online == null || !online.isEmpty()) {
            return UNKNOWN;
        }
        boolean targetInstalled = containsTarget(installed);
        boolean targetPending = containsTarget(pending);
        boolean targetSupported = containsTarget(supported);
        // These other lists describe availability that isn't ready; don't trust a contradiction.
        if (targetInstalled) return targetPending || targetSupported ? UNKNOWN : INSTALLED;
        if (targetPending) return PENDING;
        if (targetSupported) return NOT_INSTALLED;
        if (!installed.isEmpty() || !pending.isEmpty() || !supported.isEmpty()) return OTHER_LOCALES;
        return UNKNOWN;
    }

    private static boolean containsTarget(List<String> tags) {
        for (String tag : tags) {
            if (TARGET.equalsIgnoreCase(tag)) return true;
        }
        return false;
    }

    private static boolean validTags(List<String> tags) {
        if (tags == null) return false;
        for (String tag : tags) {
            if (tag == null || tag.isEmpty()) return false;
            try {
                new Locale.Builder().setLanguageTag(tag);
            } catch (IllformedLocaleException malformed) {
                return false;
            }
        }
        return true;
    }
}
