# Telugu on-device support check

Source only. This is a separate Android 13+ (API 33+) app, not part of SahayakAI’s React app or older Android fixture. Nothing in this folder enables voice. One explicit **Check / చూడండి** asks Android’s specified on-device speech recognizer whether it reports `te-IN` already installed. The app does not use the mic, request Android permissions, capture audio, initiate a model download, access the network, or save results. It sends a fixed metadata request to the local Android system service; separately implemented OEM recognition-service behavior is not verified here. No app, dependency or language pack was installed or generated.

## Outcomes

- **Installed:** the exact `te-IN` tag (BCP 47 case-insensitive) appears in the installed-on-device list with no conflicting state. This confirms only what Android reported; it does not test Telugu transcription. Generic `te`, another regional/script tag or presence in the downloadable, pending or online lists is not an installed match.
- **Pending / not installed / other language options:** separate non-ready reports from the local service. No automatic next action, download or language fallback.
- **Unsupported / no on-device service:** separately reported by the API, not inferred just from an empty list.
- **Unknown:** empty, malformed, remote-advertising or contradictory response, service refusing or unable to answer, security/permission error, or no callback within 6 seconds. No extra permission is requested. The recognizer is released on completion, timeout or leaving the foreground; late callbacks are ignored. The status is not restored or included in the Recents thumbnail.

## Why no microphone permission

[Android’s SpeechRecognizer reference](https://developer.android.com/reference/android/speech/SpeechRecognizer) includes a general microphone-permission note for the class. However, in Android 13 AOSP the [public support call and handler](https://github.com/aosp-mirror/platform_frameworks_base/blob/android-13.0.0_r1/core/java/android/speech/SpeechRecognizer.java#L452-L479) send a metadata request through a [separate system binder operation](https://github.com/aosp-mirror/platform_frameworks_base/blob/android-13.0.0_r1/services/core/java/com/android/server/speech/SpeechRecognitionManagerServiceImpl.java#L158-L163). The [service dispatch](https://github.com/aosp-mirror/platform_frameworks_base/blob/android-13.0.0_r1/core/java/android/speech/RecognitionService.java#L119-L187) checks audio rights on listening, not on its support callback. The manifest exposes only the narrow package-visibility query for an Android recognition service, not a permission. [Android’s support result reference](https://developer.android.com/reference/android/speech/RecognitionSupport) distinguishes installed, pending, downloadable and online. A provider may still refuse or omit the callback; that is **unknown**, never a reason to grant microphone access. AOSP inspection is not handset proof.

## Reproduce source checks without Android tools

From the repository root: `node --test android/telugu-support-check/tests/source.test.cjs`. Those tests inspect the in-repo source, permissions, calls and lifecycle guards; they do not run Android or certify device behavior. `tests/TeluguStatusTest.java` adds a 14-case Java-only matrix for a later environment with a JDK (compile only that test and `TeluguStatus.java` to an explicitly approved output directory; the main class is `in.sahayakai.telugusupportcheck.TeluguStatusTest`).

## Native verification boundary

The small Gradle project declares no runtime libraries, but native compilation needs an already available JDK 17, Gradle 8.9, Android platform 35 and Build Tools 34.0.0, plus cached Android Gradle Plugin 8.7.3 and its build-only dependencies ([official compatibility table](https://developer.android.com/build/releases/agp-8-7-0-release-notes#compatibility)). There is no bundled Gradle wrapper. A later, separately authorized compile-only check could use `gradle --offline compileDebugJavaWithJavac` in this folder. It would create build/cache files, not an APK. No compile, APK, signing, handset connection or native test is part of this handoff. The handset’s installed language/service, its permission policy, latency and accuracy remain unverified. Leave the main app typed-only.
