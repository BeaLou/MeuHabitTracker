// Ajusta o projeto Android gerado por `npx cap add android` (a pasta android/ não fica no git):
// permissões, link de retorno do login, ícones, som do alarme e número da versão.
// Uso (na raiz do repositório): node native/android/setup.mjs
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const APP = join(ROOT, 'android', 'app');
const MAIN = join(APP, 'src', 'main');
if (!existsSync(MAIN)) throw new Error('Rode `npx cap add android` antes deste script.');

/* ---------- AndroidManifest ---------- */
const manifestPath = join(MAIN, 'AndroidManifest.xml');
let xml = readFileSync(manifestPath, 'utf8');

const permissions = [
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.VIBRATE',
  'android.permission.WAKE_LOCK',
  'android.permission.RECEIVE_BOOT_COMPLETED',
  'android.permission.SCHEDULE_EXACT_ALARM',
  'android.permission.USE_EXACT_ALARM',
  'android.permission.USE_FULL_SCREEN_INTENT',
];
for (const p of permissions) {
  if (!xml.includes(`"${p}"`)) xml = xml.replace('</manifest>', `    <uses-permission android:name="${p}" />\n</manifest>`);
}

const deepLink = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="com.bealou.ritmo" android:host="oauth" />
            </intent-filter>
`;
if (!xml.includes('android:scheme="com.bealou.ritmo"')) {
  // entra logo antes de fechar a MainActivity
  const i = xml.indexOf('</activity>');
  if (i < 0) throw new Error('MainActivity não encontrada no AndroidManifest.');
  xml = xml.slice(0, i) + deepLink + '        ' + xml.slice(i);
}
// o Android pode "restaurar" dados antigos de outro aparelho e quebrar o login
xml = xml.replace('android:allowBackup="true"', 'android:allowBackup="false"');
writeFileSync(manifestPath, xml);

/* ---------- recursos: ícones, som, ícone de notificação ---------- */
for (const f of ['mipmap-anydpi-v26', 'drawable-v24/ic_launcher_foreground.xml', 'drawable/ic_launcher_background.xml']) {
  rmSync(join(MAIN, 'res', f), { recursive: true, force: true }); // ícone adaptativo padrão do Capacitor
}
cpSync(join(ROOT, 'native', 'android', 'res'), join(MAIN, 'res'), { recursive: true });

/* ---------- versão (cada build tem um número maior) ---------- */
const gradlePath = join(APP, 'build.gradle');
let gradle = readFileSync(gradlePath, 'utf8');
const run = Number(process.env.GITHUB_RUN_NUMBER ?? 1);
gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${run}`).replace(/versionName\s+"[^"]*"/, `versionName "1.0.${run}"`);
writeFileSync(gradlePath, gradle);

console.log('Projeto Android ajustado.');
