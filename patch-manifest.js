const fs = require("fs");
const p = "android/app/src/main/AndroidManifest.xml";
let m = fs.readFileSync(p, "utf8");
const perms = [
  '<uses-permission android:name="android.permission.CAMERA" />',
  '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
  '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />'
].filter(line => !m.includes(line)).join("\n    ");
if (perms) {
  m = m.replace("</manifest>", "    " + perms + "\n</manifest>");
  fs.writeFileSync(p, m);
  console.log("Permissions added to AndroidManifest.xml");
} else {
  console.log("Permissions already present");
}
