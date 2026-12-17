// Runs Gradle and copies the APK to android-app/YFi-Control.apk
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const dir = path.join(__dirname, 'android');
const env = { ...process.env };
if (process.platform === 'win32') {
  env.ANDROID_HOME ||= path.join(env.LOCALAPPDATA, 'Android', 'Sdk');
  const jdk22 = 'C:\\Program Files\\Java\\jdk-22';
  if (!env.JAVA_HOME && fs.existsSync(jdk22)) env.JAVA_HOME = jdk22;
}
execSync(process.platform === 'win32' ? `"${path.join(dir, 'gradlew.bat')}" assembleDebug` : './gradlew assembleDebug', { cwd: dir, env, stdio: 'inherit' });
fs.copyFileSync(path.join(dir, 'app/build/outputs/apk/debug/app-debug.apk'), path.join(__dirname, 'YFi-Control.apk'));
console.log('\nAPK ready: ' + path.join(__dirname, 'YFi-Control.apk'));
