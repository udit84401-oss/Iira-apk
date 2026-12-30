const fs = require("fs");

const mp = "android/app/src/main/AndroidManifest.xml";
let m = fs.readFileSync(mp, "utf8");
const perms = [
  '<uses-permission android:name="android.permission.INTERNET" />',
  '<uses-permission android:name="android.permission.CAMERA" />',
  '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
  '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
  '<uses-permission android:name="android.permission.VIBRATE" />'
].filter(line => !m.includes(line)).join("\n    ");
if (perms) m = m.replace("</manifest>", "    " + perms + "\n</manifest>");

if (!m.includes("android.speech.RecognitionService")) {
  m = m.replace("</manifest>",
    '    <queries>\n' +
    '        <intent><action android:name="android.intent.action.TTS_SERVICE" /></intent>\n' +
    '        <intent><action android:name="android.speech.RecognitionService" /></intent>\n' +
    '    </queries>\n</manifest>'
  );
}
fs.writeFileSync(mp, m);

const jp = "android/app/src/main/java/com/iira/assistant/MainActivity.java";
const javaCode = `package com.iira.assistant;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.webkit.JavascriptInterface;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import java.util.ArrayList;
import java.util.Locale;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private SpeechRecognizer sr;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        tts = new TextToSpeech(this, status -> {
            if (status == TextToSpeech.SUCCESS) {
                ttsReady = true;
                tts.setLanguage(new Locale("en", "IN"));
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String id) {}
                    @Override public void onDone(String id) { emitJs("window.__iiraTtsEnd && window.__iiraTtsEnd()"); }
                    @Override public void onError(String id) { emitJs("window.__iiraTtsEnd && window.__iiraTtsEnd()"); }
                });
            }
        });
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().addJavascriptInterface(new IiraBridge(), "IiraNative");
        }
    }

    private void emitJs(final String js) {
        runOnUiThread(() -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(js, null);
            }
        });
    }

    private class IiraBridge {
        @JavascriptInterface
        public void speak(final String text, final float pitch, final float rate, final String lang) {
            runOnUiThread(() -> {
                if (!ttsReady || tts == null || text == null || text.trim().isEmpty()) {
                    emitJs("window.__iiraTtsEnd && window.__iiraTtsEnd()");
                    return;
                }
                try {
                    tts.setLanguage(lang != null && lang.toLowerCase().startsWith("hi") ? new Locale("hi", "IN") : new Locale("en", "IN"));
                    tts.setPitch(pitch > 0.2f ? pitch : 1.0f);
                    tts.setSpeechRate(rate > 0.2f ? rate : 1.0f);
                    tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "u_" + System.currentTimeMillis());
                } catch (Exception e) {
                    emitJs("window.__iiraTtsEnd && window.__iiraTtsEnd()");
                }
            });
        }

        @JavascriptInterface
        public void stopSpeak() {
            runOnUiThread(() -> {
                try { if (tts != null) tts.stop(); } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void startListen(final String lang) {
            runOnUiThread(() -> {
                if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                    ActivityCompat.requestPermissions(MainActivity.this, new String[]{Manifest.permission.RECORD_AUDIO, Manifest.permission.CAMERA}, 101);
                    emitJs("window.__iiraSttErr && window.__iiraSttErr('not-allowed')");
                    return;
                }
                if (!SpeechRecognizer.isRecognitionAvailable(MainActivity.this)) {
                    emitJs("window.__iiraSttErr && window.__iiraSttErr('service-not-allowed')");
                    return;
                }
                try {
                    if (sr != null) { sr.destroy(); sr = null; }
                    sr = SpeechRecognizer.createSpeechRecognizer(MainActivity.this);
                    sr.setRecognitionListener(new RecognitionListener() {
                        @Override public void onReadyForSpeech(Bundle p) { emitJs("window.__iiraSttStart && window.__iiraSttStart()"); }
                        @Override public void onBeginningOfSpeech() {}
                        @Override public void onRmsChanged(float rms) {}
                        @Override public void onBufferReceived(byte[] b) {}
                        @Override public void onEndOfSpeech() {}
                        @Override public void onError(int err) { emitJs("window.__iiraSttErr && window.__iiraSttErr('err_" + err + "')"); }
                        @Override public void onResults(Bundle r) {
                            ArrayList<String> list = r.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                            if (list != null && !list.isEmpty()) {
                                emitJs("window.__iiraSttResult && window.__iiraSttResult(" + JSONObject.quote(list.get(0)) + ")");
                            }
                            emitJs("window.__iiraSttEnd && window.__iiraSttEnd()");
                        }
                        @Override public void onPartialResults(Bundle p) {}
                        @Override public void onEvent(int t, Bundle p) {}
                    });
                    Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                    i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                    i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, (lang != null && !lang.isEmpty()) ? lang : "en-IN");
                    i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
                    sr.startListening(i);
                } catch (Exception e) {
                    emitJs("window.__iiraSttErr && window.__iiraSttErr('failed')");
                }
            });
        }

        @JavascriptInterface
        public void stopListen() {
            runOnUiThread(() -> {
                try { if (sr != null) { sr.stopListening(); sr.cancel(); } } catch (Exception ignored) {}
            });
        }
    }

    @Override
    public void onDestroy() {
        try { if (tts != null) { tts.stop(); tts.shutdown(); } } catch (Exception ignored) {}
        try { if (sr != null) { sr.destroy(); } } catch (Exception ignored) {}
        super.onDestroy();
    }
}
`;
fs.writeFileSync(jp, javaCode);
console.log("Manifest + Native Voice Bridge OK");
