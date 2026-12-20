import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Arrays;
import java.util.Collections;
import javax.tools.Diagnostic;
import javax.tools.DiagnosticCollector;
import javax.tools.JavaCompiler;
import javax.tools.JavaFileObject;
import javax.tools.StandardJavaFileManager;
import javax.tools.ToolProvider;
import com.sun.source.util.JavacTask;

/** Parse-only Java syntax gate for hosts that don't have the Android SDK.
 * Passing this is not compilation, type checking against Android, or an APK. */
public final class CheckSource {
    public static void main(String[] args) throws Exception {
        if (args.length != 1) throw new IllegalArgumentException("Expected one Java source path");
        Path file = Paths.get(args[0]);
        JavaCompiler c = ToolProvider.getSystemJavaCompiler();
        if (c == null) throw new IllegalStateException("A JDK, not only a JRE, is required");
        DiagnosticCollector<JavaFileObject> diagnostics = new DiagnosticCollector<>();
        try (StandardJavaFileManager m = c.getStandardFileManager(diagnostics, null, java.nio.charset.StandardCharsets.UTF_8)) {
            JavacTask task = (JavacTask)c.getTask(null, m, diagnostics, Arrays.asList("-proc:none","-source","8","-Xlint:-options"),
                    null, m.getJavaFileObjectsFromPaths(Collections.singletonList(file)));
            task.parse();
            boolean ok = true;
            for (Diagnostic<?> d : diagnostics.getDiagnostics()) {
                System.out.println(d);
                if (d.getKind() == Diagnostic.Kind.ERROR) ok = false;
            }
            if (!ok) System.exit(1);
            System.out.println("Java 8 syntax parsed. Android symbols not type-checked.");
        }
    }
}
