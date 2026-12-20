package in.sahayakai.telugusupportcheck;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Insets;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionSupport;
import android.speech.RecognitionSupportCallback;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.view.View;
import android.view.WindowInsets;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

public final class CheckActivity extends Activity {
    private static final long TIMEOUT_MS = 6_000;
    private static final String IDLE = "Tap Check to ask Android.\nచూడటానికి బటన్ నొక్కండి.";
    private final Handler deadlines = new Handler(Looper.getMainLooper());
    private Object request;
    private SpeechRecognizer recognizer;
    private Button checkButton;
    private TextView status;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        setRecentsScreenshotEnabled(false);
        getWindow().setDecorFitsSystemWindows(false);
        ScrollView page = new ScrollView(this);
        page.setOnApplyWindowInsetsListener((view, insets) -> {
            Insets safe = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            return insets;
        });
        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        int padding = Math.round(20 * getResources().getDisplayMetrics().density);
        content.setPadding(padding, padding, padding, padding);
        page.addView(content);

        TextView title = new TextView(this);
        title.setTextSize(24);
        title.setAccessibilityHeading(true);
        title.setText("Telugu speech support\nతెలుగు మాటలను గుర్తించే సదుపాయం");
        content.addView(title);

        TextView note = new TextView(this);
        note.setTextSize(16);
        note.setText("Checks Android’s existing Telugu (India) support. This app doesn’t use the mic, download a model, or save the result.\n"
                + "ఫోన్‌లో తెలుగు (భారతదేశం) మాటలను గుర్తించే సదుపాయం ఉందో లేదో చూస్తుంది. ఈ యాప్ మైక్ వాడదు, మోడల్ డౌన్‌లోడ్ చేయదు, ఫలితాన్ని దాచదు.");
        content.addView(note);

        checkButton = new Button(this);
        checkButton.setText("Check / చూడండి");
        checkButton.setSaveEnabled(false);
        checkButton.setOnClickListener(view -> check());
        content.addView(checkButton);

        status = new TextView(this);
        status.setTextSize(17);
        status.setSaveEnabled(false);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        status.setText(IDLE);
        content.addView(status);
        setContentView(page);
    }

    private void check() {
        if (request != null) return;
        Object token = new Object();
        request = token;
        checkButton.setEnabled(false);
        status.setText("Checking Android support…\nఫోన్‌లో సదుపాయం ఉందో చూస్తున్నాం…");
        deadlines.postDelayed(() -> finishCheck(token, TeluguStatus.UNKNOWN_TIMEOUT), TIMEOUT_MS);

        try {
            if (!SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) {
                finishCheck(token, TeluguStatus.NO_LOCAL_SERVICE);
                return;
            }
            recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(this);
            if (recognizer == null) {
                finishCheck(token, TeluguStatus.UNKNOWN);
                return;
            }
            Intent exactRequest = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE, TeluguStatus.TARGET);
            recognizer.checkRecognitionSupport(exactRequest, getMainExecutor(), new RecognitionSupportCallback() {
                @Override public void onSupportResult(RecognitionSupport report) {
                    if (request != token) return;
                    try {
                        TeluguStatus result = report == null ? TeluguStatus.UNKNOWN : TeluguStatus.fromReport(
                                report.getInstalledOnDeviceLanguages(), report.getPendingOnDeviceLanguages(),
                                report.getSupportedOnDeviceLanguages(), report.getOnlineLanguages());
                        finishCheck(token, result);
                    } catch (SecurityException denied) {
                        finishCheck(token, TeluguStatus.UNKNOWN_PERMISSION);
                    } catch (RuntimeException unavailable) {
                        finishCheck(token, TeluguStatus.UNKNOWN);
                    }
                }

                @Override public void onError(int error) {
                    TeluguStatus result = switch (error) {
                        case SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED -> TeluguStatus.UNSUPPORTED;
                        case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> TeluguStatus.UNKNOWN_PERMISSION;
                        default -> TeluguStatus.UNKNOWN;
                    };
                    finishCheck(token, result);
                }
            });
        } catch (SecurityException denied) {
            finishCheck(token, TeluguStatus.UNKNOWN_PERMISSION);
        } catch (RuntimeException unavailable) {
            finishCheck(token, TeluguStatus.UNKNOWN);
        }
    }

    private void finishCheck(Object token, TeluguStatus result) {
        if (request != token) return;
        boolean closed = closeRequest();
        status.setText(message(closed ? result : TeluguStatus.UNKNOWN));
        checkButton.setEnabled(true);
    }

    private boolean closeRequest() {
        request = null; // Invalidate before releasing the recognizer; ignore late callbacks.
        deadlines.removeCallbacksAndMessages(null);
        SpeechRecognizer old = recognizer;
        recognizer = null;
        if (old == null) return true;
        try {
            old.destroy();
            return true;
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    @Override protected void onStop() {
        closeRequest();
        status.setText(IDLE);
        checkButton.setEnabled(true);
        super.onStop();
    }

    @Override protected void onDestroy() {
        closeRequest();
        super.onDestroy();
    }

    private static String message(TeluguStatus result) {
        return switch (result) {
            case INSTALLED -> "Android reports Telugu (India) is installed for recognition on this phone. No speech was tested.\n"
                    + "తెలుగు (భారతదేశం) మాటలను గుర్తించే సదుపాయం ఫోన్‌లో ఉందని Android చెబుతోంది. మాట్లాడి పరీక్షించలేదు.";
            case PENDING -> "Android reports the Telugu model is pending. This app did not start a download.\n"
                    + "తెలుగు మోడల్ ఇంకా సిద్ధం కాలేదని Android చెబుతోంది. ఈ యాప్ డౌన్‌లోడ్ మొదలుపెట్టలేదు.";
            case NOT_INSTALLED -> "Android lists Telugu for on-device recognition but does not report it installed.\n"
                    + "తెలుగు మాటలను ఫోన్‌లోనే గుర్తించే సదుపాయం జాబితాలో ఉంది. కానీ అది ఫోన్‌లో ఉందని Android చెప్పలేదు.";
            case OTHER_LOCALES -> "Android listed other language options, not Telugu (India).\n"
                    + "Android వేరే భాషలను చూపించింది. ఆ జాబితాలో తెలుగు (భారతదేశం) లేదు.";
            case UNSUPPORTED -> "This on-device service reported that Telugu (India) isn’t supported.\n"
                    + "తెలుగు (భారతదేశం) మాటలను గుర్తించలేమని ఫోన్‌లోని ఈ సదుపాయం తెలిపింది.";
            case NO_LOCAL_SERVICE -> "Android did not find an on-device speech recognition service.\n"
                    + "మాటలను ఫోన్‌లోనే గుర్తించే సదుపాయం Android‌కి కనిపించలేదు.";
            case UNKNOWN_PERMISSION -> "Couldn't verify Telugu support without extra permission. The app did not ask for it.\n"
                    + "మరొక అనుమతి లేకుండా తెలుగు సదుపాయాన్ని నిర్ధారించలేకపోయాం. ఈ యాప్ అనుమతి అడగలేదు.";
            case UNKNOWN_TIMEOUT -> "Android didn’t answer in time. Telugu support is unknown.\n"
                    + "Android నుంచి సమయానికి జవాబు రాలేదు. తెలుగు సదుపాయం ఉందో తెలియదు.";
            case UNKNOWN -> "Android did not confirm Telugu speech support. Keep typing for now.\n"
                    + "తెలుగు మాటలను గుర్తించే సదుపాయం ఉందని Android నిర్ధారించలేదు. ప్రస్తుతానికి టైప్ చేయండి.";
        };
    }
}
