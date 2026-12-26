package in.sahayakai.telugusupportcheck;

import java.util.Arrays;
import java.util.List;

public class TeluguStatusTest {
    private static final List<String> EMPTY = List.of();
    private static final List<String> TARGET = List.of("te-IN");

    public static void main(String[] args) {
        check(TeluguStatus.INSTALLED, TARGET, EMPTY, EMPTY, EMPTY);
        check(TeluguStatus.INSTALLED, List.of("en-IN", "TE-in"), EMPTY, List.of("hi-IN"), EMPTY);
        check(TeluguStatus.PENDING, EMPTY, TARGET, TARGET, EMPTY);
        check(TeluguStatus.NOT_INSTALLED, List.of("en-IN"), EMPTY, TARGET, EMPTY);
        check(TeluguStatus.OTHER_LOCALES, List.of("te", "te-Telu-IN", "ta-IN"), EMPTY, EMPTY, EMPTY);
        check(TeluguStatus.UNKNOWN, TARGET, TARGET, EMPTY, EMPTY);
        check(TeluguStatus.UNKNOWN, TARGET, EMPTY, TARGET, EMPTY);
        check(TeluguStatus.UNKNOWN, TARGET, EMPTY, EMPTY, List.of("en-US"));
        check(TeluguStatus.UNKNOWN, EMPTY, EMPTY, EMPTY, TARGET);
        check(TeluguStatus.UNKNOWN, EMPTY, EMPTY, EMPTY, EMPTY);
        check(TeluguStatus.UNKNOWN, null, EMPTY, EMPTY, EMPTY);
        check(TeluguStatus.UNKNOWN, TARGET, EMPTY, EMPTY, null);
        check(TeluguStatus.UNKNOWN, List.of("te_IN"), EMPTY, EMPTY, EMPTY);
        check(TeluguStatus.UNKNOWN, Arrays.asList("te-IN", null), EMPTY, EMPTY, EMPTY);
        System.out.println("14 fixed status cases passed");
    }

    private static void check(TeluguStatus expected, List<String> installed, List<String> pending,
                              List<String> supported, List<String> online) {
        TeluguStatus actual = TeluguStatus.fromReport(installed, pending, supported, online);
        if (actual != expected) throw new AssertionError("Expected " + expected + "; got " + actual);
    }
}
