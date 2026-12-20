package in.sahayakai.localfixture;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Locale;
import org.json.JSONObject;

/** Offline synthetic practice, not a production account or a ledger. */
public final class FixtureActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net/";
    private static final int PAPER = Color.rgb(249, 247, 240), INK = Color.rgb(27, 53, 44);
    private static final int EMPHASIS = Color.rgb(19, 91, 70);
    private String language = "te";
    private boolean protectedMode;
    private FrameLayout frame;
    private LinearLayout list;
    private WebView adultView;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        if (state != null) {
            String saved = state.getString("language", "te");
            if ("en".equals(saved) || "hi".equals(saved)) language = saved;
            protectedMode = state.getBoolean("protectedMode", false);
        }
        frame = new FrameLayout(this);
        frame.setBackgroundColor(PAPER);
        frame.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });
        setContentView(frame);
        if (protectedMode) lesson(false); else gate();
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        // No transcript, identifiers, numbers, choices or adult draft are persisted.
        super.onSaveInstanceState(out);
        out.putString("language", language);
        out.putBoolean("protectedMode", protectedMode);
    }
    private String t(String te, String hi, String en) {
        return "te".equals(language) ? te : ("hi".equals(language) ? hi : en);
    }
    private int dp(float value) {
        return Math.round(getResources().getDisplayMetrics().density * value);
    }
    private void clearAdult() {
        if (adultView != null) {
            frame.removeView(adultView);
            adultView.stopLoading();
            adultView.destroy();
            adultView = null;
        }
    }
    private void page() {
        clearAdult();
        frame.removeAllViews();
        ScrollView scroller = new ScrollView(this);
        scroller.setFillViewport(true);
        list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        list.setPadding(dp(20), dp(24), dp(20), dp(24));
        scroller.addView(list);
        frame.addView(scroller);
    }
    private void text(String words, int sp, boolean heading) {
        TextView view = new TextView(this);
        view.setText(words);
        view.setTextSize(sp);
        view.setTextColor(heading ? EMPHASIS : INK);
        view.setTextLocale(Locale.forLanguageTag(language));
        view.setPadding(0, dp(5), 0, dp(8));
        if (heading) {
            view.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
            if (Build.VERSION.SDK_INT >= 28) view.setAccessibilityHeading(true);
        }
        list.addView(view);
    }
    private void button(String words, Runnable action) {
        Button b = new Button(this);
        b.setText(words);
        b.setTextLocale(Locale.forLanguageTag(language));
        b.setAllCaps(false);
        b.setTextColor(INK);
        b.setMinHeight(dp(52));
        b.setMinWidth(dp(52));
        b.setOnClickListener(v -> action.run());
        list.addView(b);
    }
    private void languages(Runnable redraw) {
        text(t("భాష", "भाषा", "Language"), 18, true);
        for (String lang : new String[]{"te", "hi", "en"}) {
            final String code = lang;
            String name = "te".equals(code) ? "తెలుగు" : ("hi".equals(code) ? "हिन्दी" : "English");
            button((language.equals(code) ? "✓  " : "") + name, () -> { language = code; redraw.run(); });
        }
    }
    private void gate() {
        if (protectedMode) { lesson(false); return; }
        page();
        text(t("సహాయక్ · సాధన", "सहायक · अभ्यास", "Sahayak · Practice"), 28, true);
        text(t("ఇది మీ ఫోన్‌లో జరిగే కల్పిత సాధన. ఖాతా లేదా పేరు అవసరం లేదు.",
                "यह फ़ोन पर चलने वाला काल्पनिक अभ्यास है। नाम या खाता नहीं चाहिए।",
                "A fictional practice session on this phone. No account or name needed."), 18, false);
        button(t("18 ఏళ్లలోపు లేదా తెలియదు · ఆటతో నేర్చుకోండి",
                "18 से कम या पक्का नहीं · खेलकर सीखें", "Under 18 or unsure · Try a learning game"),
                () -> { protectedMode = true; lesson(false); });
        button(t("నా వయసు 18 లేదా అంతకంటే ఎక్కువ · నమూనా చూడండి",
                "मैं 18 साल या उससे ज़्यादा का हूँ · उदाहरण देखें", "I'm 18 or older · Explore the example"),
                this::adult);
        languages(this::gate);
    }
    private JSONObject readLesson() throws Exception {
        StringBuilder s = new StringBuilder();
        try (BufferedReader r = new BufferedReader(new InputStreamReader(
                getAssets().open("lesson.v1.json"), StandardCharsets.UTF_8))) {
            String line;
            while ((line = r.readLine()) != null) s.append(line);
        }
        return new JSONObject(s.toString());
    }
    private String rupees(int paise) {
        return String.format(Locale.ROOT, "₹%d.%02d", paise / 100, paise % 100);
    }
    private void lesson(boolean revealed) {
        protectedMode = true;
        page();
        text(t("ఆటతో లెక్కలు", "खेल-खेल में हिसाब", "Play with numbers"), 28, true);
        text(t("ఇది కేవలం ఆట. నిజమైన అమ్మకాలు, డబ్బు లేవు.", "यह सिर्फ़ खेल है। कोई असली बिक्री या पैसा नहीं।",
                "Fictional learning only. No real sale or money."), 18, false);
        try {
            JSONObject lesson = readLesson();
            text(lesson.getJSONObject("question").getString(language), 22, false);
            if (revealed) {
                String cash = rupees(lesson.getInt("answer_cash_paise"));
                int left = lesson.getInt("remaining_units");
                text(t("ఆటలో మొత్తం: " + cash + ". మిగిలినవి: " + left + ".",
                        "खेल में कुल: " + cash + "। बाकी: " + left + "।",
                        "In the game: " + cash + " in total. " + left + " left."), 20, true);
                button(t("మళ్లీ చూడండి", "फिर से आज़माएँ", "Try again"), () -> lesson(false));
            } else {
                button(t("జవాబు చూపించు", "जवाब देखें", "Show the answer"), () -> lesson(true));
            }
        } catch (Exception ignored) {
            text(t("పాఠం అందుబాటులో లేదు.", "पाठ उपलब्ध नहीं है।", "Lesson unavailable."), 18, false);
        }
        languages(() -> lesson(false));
        button(t("ముగించు", "बंद करें", "Finish"), this::finish);
    }
    private static WebResourceResponse denied() {
        return new WebResourceResponse("text/plain", "utf-8", 403, "Closed",
                Collections.singletonMap("Cache-Control", "no-store"), new ByteArrayInputStream(new byte[0]));
    }
    private void adult() {
        if (protectedMode) { lesson(false); return; }
        frame.removeAllViews();
        final WebView view = new WebView(this);
        adultView = view;
        view.setSaveEnabled(false);
        WebView.setWebContentsDebuggingEnabled(false);
        CookieManager.getInstance().setAcceptCookie(false);
        WebSettings s = view.getSettings();
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setDomStorageEnabled(false);
        s.setBlockNetworkLoads(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setGeolocationEnabled(false);
        // Only packaged scripts run; no native bridge, external intent or file picker.
        s.setJavaScriptEnabled(true);
        view.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) { request.deny(); }
        });
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (!"GET".equals(req.getMethod()) || !"https".equals(u.getScheme())
                        || !"appassets.androidplatform.net".equals(u.getEncodedAuthority())
                        || u.getEncodedQuery() != null) return denied();
                String path = u.getEncodedPath();
                String type;
                if ("/index.html".equals(path)) type = "text/html";
                else if ("/journey.css".equals(path)) type = "text/css";
                else if ("/journey.js".equals(path)) type = "text/javascript";
                else if ("/home_idli.v1.json".equals(path)) type = "application/json";
                else return denied();
                try {
                    InputStream data = getAssets().open(path.substring(1));
                    return new WebResourceResponse(type, "utf-8", 200, "OK",
                            Collections.singletonMap("Cache-Control", "no-store"), data);
                } catch (Exception ignored) { return denied(); }
            }
        });
        frame.addView(view);
        view.loadUrl(ORIGIN + "index.html#" + language);
    }
    @Override public void onBackPressed() {
        if (adultView != null && !protectedMode) gate(); else super.onBackPressed();
    }
    @Override protected void onStop() {
        // A shared phone must not resume into the previous adult preview.
        if (adultView != null) gate();
        super.onStop();
    }
    @Override protected void onDestroy() {
        clearAdult();
        super.onDestroy();
    }
}
