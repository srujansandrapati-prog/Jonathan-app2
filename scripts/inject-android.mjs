import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const javaSrcDir = path.join(root, 'native-android');
const javaDestDir = path.join(root, 'android', 'app', 'src', 'main', 'java', 'com', 'srujan', 'jonathan');
const manifestPath = path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');

// 1. Copy custom native Java classes
fs.mkdirSync(javaDestDir, { recursive: true });
for (const file of ['MainActivity.java', 'JonathanAlarmPlugin.java', 'AlarmReceiver.java', 'BootReceiver.java']) {
  const from = path.join(javaSrcDir, file);
  const to = path.join(javaDestDir, file);
  fs.copyFileSync(from, to);
  console.log(`Injected ${file}`);
}

// 2. Patch AndroidManifest.xml
let manifest = fs.readFileSync(manifestPath, 'utf8');

const permissions = [
  'android.permission.SCHEDULE_EXACT_ALARM',
  'android.permission.USE_EXACT_ALARM',
  'android.permission.WAKE_LOCK',
  'android.permission.USE_FULL_SCREEN_INTENT',
  'android.permission.RECEIVE_BOOT_COMPLETED',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.VIBRATE',
  'android.permission.RECORD_AUDIO',
  'android.permission.MODIFY_AUDIO_SETTINGS'
];

const missingPerms = permissions
  .filter((p) => !manifest.includes(p))
  .map((p) => `    <uses-permission android:name="${p}" />`)
  .join('\n');

if (missingPerms) {
  manifest = manifest.replace('<application', `${missingPerms}\n\n    <application`);
}

// Enable lock-screen display on MainActivity
if (!manifest.includes('android:showWhenLocked="true"')) {
  manifest = manifest.replace(
    /android:name="\.MainActivity"/,
    'android:name=".MainActivity"\n            android:showWhenLocked="true"\n            android:turnScreenOn="true"'
  );
}

// Register AlarmReceiver and BootReceiver
if (!manifest.includes('android:name=".AlarmReceiver"')) {
  const receiversXml = `
        <receiver
            android:name=".AlarmReceiver"
            android:enabled="true"
            android:exported="false" />

        <receiver
            android:name=".BootReceiver"
            android:enabled="true"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
                <action android:name="android.intent.action.TIMEZONE_CHANGED" />
            </intent-filter>
        </receiver>
    </application>`;

  manifest = manifest.replace('</application>', receiversXml);
}

fs.writeFileSync(manifestPath, manifest, 'utf8');
console.log('Patched AndroidManifest.xml successfully.');
