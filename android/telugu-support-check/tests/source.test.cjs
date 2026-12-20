const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const local = (name) => fs.readFileSync(path.resolve(__dirname, '..', name), 'utf8');
const manifest = local('src/main/AndroidManifest.xml');
const javaPath = 'src/main/java/in/sahayakai/telugusupportcheck/';
const activity = local(javaPath + 'CheckActivity.java');
const classifier = local(javaPath + 'TeluguStatus.java');
const java = activity + '\n' + classifier;

test('Android 13 minimum; app has no permissions, backups or cleartext', () => {
    assert.match(local('build.gradle'), /\bminSdk\s+33\b/);
    assert.match(manifest, /android:allowBackup="false"/);
    assert.match(manifest, /android:usesCleartextTraffic="false"/);
    assert.doesNotMatch(manifest, /<(?:uses-permission[\w-]*|permission|service|provider|receiver|uses-library)\b/);
    assert.deepEqual([...manifest.matchAll(/<action android:name="([^"]+)"/g)].map(x => x[1]),
        ['android.speech.RecognitionService', 'android.intent.action.MAIN']);
    assert.match(manifest, /<queries>\s*<intent>\s*<action android:name="android\.speech\.RecognitionService"\s*\/>\s*<\/intent>\s*<\/queries>/);
});

test('only one explicit Check control can start the native status query', () => {
    assert.equal([...activity.matchAll(/\bnew Button\s*\(/g)].length, 1);
    assert.equal([...activity.matchAll(/\bcheck\s*\(\s*\)/g)].length, 2);
    assert.match(activity, /\.setOnClickListener\(view -> check\(\)\)/);
    assert.match(activity, /private void check\(\) \{\s*if \(request != null\) return;/);
    assert.match(activity, /setAccessibilityHeading\(true\)/);
    assert.match(activity, /ACCESSIBILITY_LIVE_REGION_POLITE/);
});

test('factory is native on-device only, after availability; fixed recognition intent is metadata only', () => {
    assert.deepEqual([...activity.matchAll(/\bSpeechRecognizer\.([A-Za-z][A-Za-z]+)\s*\(/g)].map(x => x[1]),
        ['isOnDeviceRecognitionAvailable', 'createOnDeviceSpeechRecognizer']);
    assert.match(activity, /if \(!SpeechRecognizer\.isOnDeviceRecognitionAvailable\(this\)\) \{\s*finishCheck\(token, TeluguStatus\.NO_LOCAL_SERVICE\);\s*return;\s*\}/);
    assert.deepEqual([...activity.matchAll(/\.putExtra\(RecognizerIntent\.(EXTRA_[A-Z_]+),/g)].map(x => x[1]),
        ['EXTRA_LANGUAGE_MODEL', 'EXTRA_LANGUAGE']);
    assert.match(activity, /EXTRA_LANGUAGE, TeluguStatus\.TARGET/);
    assert.match(classifier, /TARGET = "te-IN";/);
    assert.match(activity, /recognizer\.checkRecognitionSupport\(exactRequest, getMainExecutor\(\), new RecognitionSupportCallback/);
    assert.equal([...activity.matchAll(/\.checkRecognitionSupport\(/g)].length, 1);
});

test('no permission request, capture, listening, download, alternate recognizer, network or persistence code', () => {
    assert.doesNotMatch(java, /\b(?:requestPermissions|setRecognitionListener|startListening|stopListening|triggerModelDownload|createSpeechRecognizer|isRecognitionAvailable|EXTRA_PREFER_OFFLINE|EXTRA_AUDIO_SOURCE|startActivity|startService|launch|MediaRecorder|AudioRecord|AudioManager|WebView|HttpURLConnection|HttpClient|Socket|Uri|URL|TelephonyManager|Settings|SharedPreferences|getFilesDir|openFileOutput|Files|Log|onSaveInstanceState|savedStateHandle|RECORD_AUDIO|INTERNET)\b/);
    assert.doesNotMatch(java, /https?:\/\/|\bSystem\.out\b/);
    assert.match(activity, /setRecentsScreenshotEnabled\(false\)/);
    assert.match(activity, /status\.setSaveEnabled\(false\)/);
    assert.match(activity, /checkButton\.setSaveEnabled\(false\)/);
});

test('only exact installed Telugu can become ready; explicit pending, missing and remote distinctions stay closed', () => {
    assert.match(activity, /report\.getInstalledOnDeviceLanguages\(\), report\.getPendingOnDeviceLanguages\(\),\s*report\.getSupportedOnDeviceLanguages\(\), report\.getOnlineLanguages\(\)/);
    assert.match(classifier, /if \(!validTags\(installed\).*?!online\.isEmpty\(\)\) \{\s*return UNKNOWN;/s);
    assert.match(classifier, /boolean targetInstalled = containsTarget\(installed\)/);
    assert.match(classifier, /if \(targetInstalled\) return targetPending \|\| targetSupported \? UNKNOWN : INSTALLED;/);
    assert.match(classifier, /if \(targetPending\) return PENDING;/);
    assert.match(classifier, /if \(targetSupported\) return NOT_INSTALLED;/);
    assert.match(classifier, /return OTHER_LOCALES;/);
    assert.match(classifier, /TARGET\.equalsIgnoreCase\(tag\)/);
    assert.match(classifier, /new Locale\.Builder\(\)\.setLanguageTag\(tag\)/);
    assert.doesNotMatch(classifier, /startsWith\(|getLanguage\(\)|Locale\.getDefault/);
    assert.equal([...classifier.matchAll(/[:?]\s*INSTALLED\b/g)].length, 1);
});

test('timeout, no response, denied permission, other errors and null support are not ready', () => {
    assert.match(activity, /TIMEOUT_MS = 6_000;/);
    assert.match(activity, /deadlines\.postDelayed\(\(\) -> finishCheck\(token, TeluguStatus\.UNKNOWN_TIMEOUT\), TIMEOUT_MS\)/);
    assert.match(activity, /case SpeechRecognizer\.ERROR_INSUFFICIENT_PERMISSIONS -> TeluguStatus\.UNKNOWN_PERMISSION;/);
    assert.match(activity, /case SpeechRecognizer\.ERROR_LANGUAGE_NOT_SUPPORTED -> TeluguStatus\.UNSUPPORTED;/);
    assert.match(activity, /default -> TeluguStatus\.UNKNOWN;/);
    assert.match(activity, /report == null \? TeluguStatus\.UNKNOWN/);
    assert.match(activity, /catch \(SecurityException denied\) \{\s*finishCheck\(token, TeluguStatus\.UNKNOWN_PERMISSION\)/);
    assert.match(activity, /catch \(RuntimeException unavailable\) \{\s*finishCheck\(token, TeluguStatus\.UNKNOWN\)/);
});

test('callback/timeout completions are guarded; lifecycle releases and forgets before a late result', () => {
    assert.match(activity, /onSupportResult\(RecognitionSupport report\) \{\s*if \(request != token\) return;/);
    assert.match(activity, /private void finishCheck\(Object token, TeluguStatus result\) \{\s*if \(request != token\) return;\s*boolean closed = closeRequest\(\);\s*status\.setText\(message\(closed \? result : TeluguStatus\.UNKNOWN\)\)/);
    const close = activity.slice(activity.indexOf('private boolean closeRequest'), activity.indexOf('protected void onStop'));
    assert.ok(close.indexOf('request = null') < close.indexOf('old.destroy()'));
    assert.match(close, /deadlines\.removeCallbacksAndMessages\(null\)/);
    assert.match(close, /recognizer = null;\s*if \(old == null\) return true;/);
    assert.match(activity, /onStop\(\) \{\s*closeRequest\(\);\s*status\.setText\(IDLE\);\s*checkButton\.setEnabled\(true\)/);
    assert.match(activity, /onDestroy\(\) \{\s*closeRequest\(\)/);
});

test('positive UI wording reports metadata, not successful speech', () => {
    assert.match(activity, /case INSTALLED -> "Android reports Telugu \(India\) is installed for recognition on this phone\. No speech was tested\./);
    assert.match(activity, /case UNKNOWN_PERMISSION -> "Couldn't verify Telugu support without extra permission\./);
    assert.doesNotMatch(activity, /getPackageManager|resolveActivity|Build\.MODEL|ANDROID_ID|providerName/);
});
