// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// One or more mutations per rule. Each takes the compliant fixture (a Map of paths) and breaks it
// in the exact way its rule must catch. tests/wearos/rules.selftest.test.mjs executes every one.
import fs from 'node:fs';
import { REPO } from '../lib/project.mjs';

const K = 'src/main/kotlin/net/maniacos/numa/';
export const F = {
  manifest: 'app/src/main/AndroidManifest.xml',
  appBuild: 'app/build.gradle.kts',
  settings: 'settings.gradle.kts',
  catalog: 'gradle/libs.versions.toml',
  verification: 'gradle/verification-metadata.xml',
  logic: 'build-logic/convention/build.gradle.kts',
  logicKt: 'build-logic/convention/src/main/kotlin/NumaConventionPlugin.kt',
  themes: 'app/src/main/res/values/themes.xml',
  appStrings: 'app/src/main/res/values/strings.xml',
  dsStrings: 'core/designsystem/src/main/res/values/strings.xml',
  extraction: 'app/src/main/res/xml/data_extraction_rules.xml',
  network: 'app/src/main/res/xml/network_security_config.xml',
  numaApp: `app/${K}app/NumaApp.kt`,
  router: `app/${K}app/IntentRouter.kt`,
  routes: `core/navigation/${K}core/navigation/Routes.kt`,
  navHost: `core/navigation/${K}core/navigation/NumaNavHost.kt`,
  colors: `core/designsystem/${K}core/designsystem/theme/NumaColors.kt`,
  typography: `core/designsystem/${K}core/designsystem/theme/NumaTypography.kt`,
  motion: `core/designsystem/${K}core/designsystem/theme/NumaMotion.kt`,
  dimens: `core/designsystem/${K}core/designsystem/theme/NumaDimens.kt`,
  jsJson: `core/model/${K}core/model/json/JsJson.kt`,
  fingerprint: `core/domain/${K}core/domain/persona/AnswersFingerprint.kt`,
  legalGate: `core/domain/${K}core/domain/legal/LegalGate.kt`,
  eraser: `core/data/${K}core/data/LocalDataEraser.kt`,
  dbKey: `core/data/${K}core/data/DatabaseKey.kt`,
  headers: `core/network/${K}core/network/NumaHeaders.kt`,
  http: `core/network/${K}core/network/NumaHttpClient.kt`,
  api: `core/network/${K}core/network/NumaApi.kt`,
  permission: `core/platform/${K}core/platform/permission/PermissionRequests.kt`,
  haptics: `core/platform/${K}core/platform/haptics/NumaHaptics.kt`,
  reminder: `core/platform/${K}core/platform/alarm/ReminderScheduler.kt`,
  suggestion: `core/platform/${K}core/platform/alarm/SuggestionScheduler.kt`,
  reschedule: `core/platform/${K}core/platform/alarm/RescheduleReceiver.kt`,
  channels: `core/platform/${K}core/platform/notification/NotificationChannels.kt`,
  notification: `core/platform/${K}core/platform/notification/SuggestionNotification.kt`,
  actionReceiver: `core/platform/${K}core/platform/notification/SuggestionActionReceiver.kt`,
  location: `core/platform/${K}core/platform/sensor/LocationSource.kt`,
  home: `feature/home/${K}feature/home/HomeScreen.kt`,
  homeBack: `feature/home/${K}feature/home/HomeBack.kt`,
  recs: `feature/recommendations/${K}feature/recommendations/RecommendationsScreen.kt`,
  memories: `feature/memory/${K}feature/memory/MemoriesScreen.kt`,
  tile: `surface/tile/${K}surface/tile/NumaTileService.kt`,
  homeBuild: 'feature/home/build.gradle.kts'
};

export function edit(files, path, from, to) {
  const text = files.get(path);
  if (text == null) throw new Error(`Mutation: missing ${path}`);
  if (!text.includes(from)) throw new Error(`Mutation: "${from}" not found in ${path}`);
  files.set(path, text.replace(from, to));
}

const add = (files, path, text) => files.set(path, text);

function repoEdit(files, rel, from, to) {
  if (!files.has('@repo/' + rel)) files.set('@repo/' + rel, fs.readFileSync(REPO + rel, 'utf8'));
  edit(files, '@repo/' + rel, from, to);
}

const del = (files, path) => { if (!files.delete(path)) throw new Error(`Mutation: missing ${path}`); };
const kt = (pkg, body) => `package net.maniacos.numa.${pkg}\n\n${body}\n`;
const homeFile = body => [`feature/home/${K}feature/home/Mutant.kt`, kt('feature.home', body)];
const m = (rule, name, apply) => ({ rule, name, apply });
const homeAdd = (rule, name, body) => m(rule, name, f => add(f, ...homeFile(body)));

export const MUTATIONS = [
  // UI
  m('UI-01', 'two AppScaffolds', f => edit(f, F.numaApp, 'AppScaffold {', 'AppScaffold { AppScaffold { }')),
  m('UI-01', 'AppScaffold outside NumaApp', f => { edit(f, F.numaApp, 'AppScaffold {', 'Box {'); add(f, ...homeFile('@Composable fun Shell() { AppScaffold { } }')); }),
  homeAdd('UI-03', 'ScalingLazyColumn', '@Composable fun L() { ScalingLazyColumn { } }'),
  m('UI-03', 'Material 2 import', f => edit(f, F.home, 'import androidx.wear.compose.material3.Button', 'import androidx.wear.compose.material.Button')),
  m('UI-03', 'Horologist in catalog', f => edit(f, F.catalog, '[libraries]', '[libraries]\nhorologist-compose = { module = "com.google.android.horologist:horologist-compose-layout", version = "0.7.0" }')),
  m('UI-04', 'missing contentPadding', f => edit(f, F.home, 'TransformingLazyColumn(state = state, contentPadding = contentPadding)', 'TransformingLazyColumn(state = state)')),
  m('UI-05', 'missing transformedHeight', f => edit(f, F.home, 'modifier = Modifier.transformedHeight(this, transformationSpec),', '')),
  m('UI-05', 'missing SurfaceTransformation', f => edit(f, F.home, 'transformation = SurfaceTransformation(transformationSpec)', 'enabled = true')),
  homeAdd('UI-06', 'standalone EdgeButton', '@Composable fun B() { EdgeButton(onClick = {}) { } }'),
  homeAdd('UI-07', 'hardcoded Color hex', 'val c = Color(0xFF336699)'),
  homeAdd('UI-07', 'named Color constant', 'val c = Color.Red'),
  homeAdd('UI-08', 'hardcoded sp size', 'val s = TextStyle(fontSize = 14.sp)'),
  m('UI-09', 'hardcoded Text literal', f => edit(f, F.home, 'Text(items[index])', 'Text("Hello")')),
  homeAdd('UI-09', 'hardcoded contentDescription', '@Composable fun I(v: ImageVector) { Icon(imageVector = v, contentDescription = "Microphone") }'),
  m('UI-10', 'missing font-scale preview', f => edit(f, F.home, '@WearPreviewFontScales\n', '')),
  homeAdd('UI-11', 'keepScreenOn', '@Composable fun K() { Box(Modifier.keepScreenOn()) }'),
  homeAdd('UI-11', 'wake lock', 'fun w(pm: PowerManager) = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "numa:x")'),
  m('UI-12', 'Compose foundation pager', f => edit(f, F.home, 'import androidx.compose.ui.Modifier', 'import androidx.compose.ui.Modifier\nimport androidx.compose.foundation.pager.HorizontalPager')),
  m('UI-13', 'screen transition under 200 ms', f => edit(f, F.motion, 'const val screen = 220', 'const val screen = 150')),
  homeAdd('UI-13', 'hardcoded tween duration', 'val spec = tween<Float>(300)'),
  m('UI-13', 'missing screen duration token', f => edit(f, F.motion, 'const val screen = 220', 'const val screenFade = 220')),
  m('UI-14', 'non-black background color', f => edit(f, F.colors, 'val background = Color(0xFF000000)', 'val background = Color(0xFF101715)')),
  m('UI-14', 'non-black splash background', f => edit(f, F.themes, '<item name="windowSplashScreenBackground">@android:color/black</item>', '<item name="windowSplashScreenBackground">#101715</item>')),
  m('UI-14', 'missing Theme.SplashScreen parent', f => edit(f, F.themes, 'parent="Theme.SplashScreen"', 'parent="Theme.Numa"')),
  m('UI-15', 'font size below 10 sp', f => edit(f, F.typography, 'fontSize = 10.sp', 'fontSize = 9.sp')),
  m('UI-15', 'touch target below 48 dp', f => edit(f, F.dimens, 'touchTarget = 48.dp', 'touchTarget = 40.dp')),
  m('UI-16', 'missing launcher icon resource', f => edit(f, F.manifest, 'android:icon="@mipmap/numa_launcher"', 'android:icon="@mipmap/ic_launcher"')),
  m('UI-16', 'different app name', f => edit(f, F.appStrings, '>Numa<', '>Numa Wear<')),
  // Navigation and accessibility
  m('NAV-01', 'navigation-compose import', f => edit(f, F.navHost, 'import androidx.compose.runtime.Composable', 'import androidx.compose.runtime.Composable\nimport androidx.navigation.compose.NavHost')),
  m('NAV-01', 'missing swipe-dismiss strategy', f => edit(f, F.navHost, 'sceneStrategy = rememberSwipeDismissableSceneStrategy(),', '')),
  m('NAV-03', 'empty BackHandler', f => edit(f, F.homeBack, 'BackHandler { onExit() }', 'BackHandler { }')),
  homeAdd('NAV-03', 'BackHandler blocked by loading', '@Composable fun Busy(isLoading: Boolean) { BackHandler(enabled = isLoading) { stop() } }'),
  homeAdd('NAV-04', 'intent extras outside IntentRouter', 'fun r(i: Intent) = i.getStringExtra("numaRoute")'),
  m('A11Y-01', 'Icon without contentDescription', f => edit(f, F.homeBack, 'Icon(imageVector = icon, contentDescription = stringResource(R.string.ai_report_action))', 'Icon(imageVector = icon, tint = NumaColors.text)')),
  homeAdd('A11Y-02', 'forced fontScale', '@Composable fun D(content: @Composable () -> Unit) { CompositionLocalProvider(LocalDensity provides Density(density = 2f, fontScale = 1f), content = content) }'),
  m('A11Y-03', 'muted text contrast too low', f => edit(f, F.colors, 'val muted = Color(0xFFC8C8C8)', 'val muted = Color(0xFF8A8A8A)')),
  m('A11Y-03', 'accent contrast too low', f => edit(f, F.colors, 'val accent = Color(0xFF8FD9C4)', 'val accent = Color(0xFF1F5F4F)')),
  m('A11Y-03', 'missing color token', f => edit(f, F.colors, '    val iconSurface = Color(0xFF222222)\n', '')),
  homeAdd('A11Y-04', 'direct vibration outside NumaHaptics', 'fun v(vibrator: Vibrator) = vibrator.vibrate(VibrationEffect.createOneShot(30, 255))'),
  m('A11Y-04', 'haptics enabled by default', f => edit(f, F.haptics, 'const val DEFAULT_ENABLED = false', 'const val DEFAULT_ENABLED = true')),
  // Manifest
  m('MAN-01', 'missing watch uses-feature', f => edit(f, F.manifest, '<uses-feature android:name="android.hardware.type.watch" android:required="true" />', '')),
  m('MAN-02', 'standalone set to false', f => edit(f, F.manifest, 'android:name="com.google.android.wearable.standalone" android:value="true"', 'android:name="com.google.android.wearable.standalone" android:value="false"')),
  m('MAN-03', 'allowBackup enabled', f => edit(f, F.manifest, 'android:allowBackup="false"', 'android:allowBackup="true"')),
  m('MAN-03', 'extraction rules include data', f => edit(f, F.extraction, '<cloud-backup>', '<cloud-backup>\n        <include domain="sharedpref" path="." />')),
  m('MAN-04', 'cleartext enabled in base-config', f => edit(f, F.network, '<base-config cleartextTrafficPermitted="false">', '<base-config cleartextTrafficPermitted="true">')),
  m('MAN-04', 'user certificates trusted', f => edit(f, F.network, '<certificates src="system" />', '<certificates src="system" />\n            <certificates src="user" />')),
  m('MAN-04', 'usesCleartextTraffic enabled', f => edit(f, F.manifest, 'android:allowBackup="false"', 'android:allowBackup="false"\n        android:usesCleartextTraffic="true"')),
  m('MAN-05', 'exported internal receiver', f => edit(f, F.manifest, 'SuggestionActionReceiver" android:exported="false"', 'SuggestionActionReceiver" android:exported="true"')),
  m('MAN-05', 'missing android:exported', f => edit(f, F.manifest, 'SuggestionActionReceiver" android:exported="false"', 'SuggestionActionReceiver"')),
  m('MAN-06', 'two launcher activities', f => edit(f, F.manifest, '<receiver android:name="net.maniacos.numa.core.platform.alarm.RescheduleReceiver"', '<activity android:name=".Other" android:exported="true"><intent-filter><action android:name="android.intent.action.MAIN" /><category android:name="android.intent.category.LAUNCHER" /></intent-filter></activity>\n        <receiver android:name="net.maniacos.numa.core.platform.alarm.RescheduleReceiver"')),
  m('MAN-07', 'debuggable manifest flag', f => edit(f, F.manifest, 'android:allowBackup="false"', 'android:allowBackup="false"\n        android:debuggable="true"')),
  m('MAN-08', 'missing geo query scheme', f => edit(f, F.manifest, '<data android:scheme="geo" />', '<data android:scheme="https" />')),
  // Permissions
  m('PERM-01', 'unapproved permission', f => edit(f, F.manifest, '<uses-permission android:name="android.permission.INTERNET" />', '<uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="android.permission.CAMERA" />')),
  m('PERM-02', 'background location permission', f => edit(f, F.manifest, '<uses-permission android:name="android.permission.INTERNET" />', '<uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="android.permission.ACCESS_BACKGROUND_LOCATION" />')),
  m('PERM-02', 'foreground service permission', f => edit(f, F.manifest, '<uses-permission android:name="android.permission.INTERNET" />', '<uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_LOCATION" />')),
  m('PERM-02', 'USE_EXACT_ALARM permission', f => edit(f, F.manifest, '<uses-permission android:name="android.permission.INTERNET" />', '<uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="android.permission.USE_EXACT_ALARM" />')),
  m('PERM-03', 'BODY_SENSORS without maxSdkVersion', f => edit(f, F.manifest, 'android.permission.BODY_SENSORS" android:maxSdkVersion="35"', 'android.permission.BODY_SENSORS"')),
  m('PERM-03', 'missing READ_HEART_RATE', f => edit(f, F.manifest, '<uses-permission android:name="android.permission.health.READ_HEART_RATE" />', '')),
  homeAdd('PERM-04', 'permission request outside core/platform/permission', '@Composable fun P() = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { }'),
  m('PERM-05', 'fine location without coarse', f => edit(f, F.permission, 'arrayOf(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION)', 'arrayOf(Manifest.permission.ACCESS_FINE_LOCATION)')),
  m('PERM-05', 'coarse location omitted from manifest', f => edit(f, F.manifest, '<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />', '')),
  m('PERM-06', 'runtime permission missing from docs/permissions.md', f => repoEdit(f, 'docs/permissions.md', '`android.permission.RECORD_AUDIO`', 'RECORD_AUDIO')),
  // Privacy
  m('PRIV-01', 'location without LegalGate', f => { edit(f, F.location, 'import net.maniacos.numa.core.domain.legal.LegalGate\n', ''); edit(f, F.location, ', private val gate: LegalGate', ''); edit(f, F.location, 'if (gate.allows()) client', 'if (true) client'); }),
  m('PRIV-02', 'Crashlytics dependency', f => edit(f, F.catalog, '[libraries]', '[libraries]\nfirebase-crashlytics = { module = "com.google.firebase:firebase-crashlytics", version = "19.0.0" }')),
  m('PRIV-03', 'android.util.Log in main', f => edit(f, F.reschedule, 'if (intent.action == null) return', 'android.util.Log.d("numa", "reschedule")\n        if (intent.action == null) return')),
  homeAdd('PRIV-03', 'println in main', 'fun p() = println("debug")'),
  homeAdd('PRIV-04', 'ANDROID_ID access', 'fun id(c: Context) = Settings.Secure.getString(c.contentResolver, Settings.Secure.ANDROID_ID)'),
  m('PRIV-05', 'database missing from LocalDataEraser', f => add(f, `core/data/${K}core/data/CacheDatabase.kt`, kt('core.data', '@Database(entities = [CacheEntity::class], version = 1)\nabstract class CacheDatabase : RoomDatabase()'))),
  // Alarms and notifications
  m('ALARM-01', 'missing canScheduleExactAlarms check', f => edit(f, F.reminder, 'if (alarms.canScheduleExactAlarms()) {', 'if (true) {')),
  m('ALARM-01', 'missing setWindow fallback', f => edit(f, F.reminder, 'alarms.setWindow(AlarmManager.RTC_WAKEUP, dueAt, WINDOW_MS, pending)', 'alarms.set(AlarmManager.RTC_WAKEUP, dueAt, pending)')),
  m('ALARM-01', 'exact alarm outside ReminderScheduler', f => edit(f, F.suggestion, 'alarms.setWindow(AlarmManager.RTC_WAKEUP, at, WINDOW_MS, pending)', 'alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)')),
  m('ALARM-02', 'AlarmManager in receiver', f => edit(f, F.reschedule, 'if (intent.action == null) return', 'val a = context.getSystemService(AlarmManager::class.java)\n        if (intent.action == null) return')),
  m('ALARM-03', 'missing TIMEZONE_CHANGED action', f => edit(f, F.manifest, '<action android:name="android.intent.action.TIMEZONE_CHANGED" />', '')),
  m('ALARM-03', 'missing RECEIVE_BOOT_COMPLETED', f => edit(f, F.manifest, '<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />', '')),
  m('ALARM-04', 'timestamp-derived PendingIntent code', f => edit(f, F.reminder, 'reminderId.hashCode(), intent', 'System.currentTimeMillis().toInt(), intent')),
  m('NOTIF-01', 'unapproved notification channel ID', f => edit(f, F.channels, 'const val SUGGESTIONS = "suggestions"', 'const val SUGGESTIONS = "ideas"')),
  homeAdd('NOTIF-01', 'channel created outside NotificationChannels', 'fun c() = NotificationChannel("reminders", "x", 3)'),
  m('NOTIF-02', 'notify without permission check', f => edit(f, F.notification, 'if (!manager.areNotificationsEnabled()) return', '')),
  m('NOTIF-03', 'only two notification actions', f => edit(f, F.notification, '.addAction(0, "?", curious)', '')),
  m('NOTIF-03', 'inspect action does not open activity', f => edit(f, F.notification, 'PendingIntent.getActivity(context, code + 3, launch', 'PendingIntent.getBroadcast(context, code + 3, launch')),
  m('NOTIF-04', 'full-screen intent', f => edit(f, F.notification, '.setContentTitle(question)', '.setContentTitle(question)\n            .setFullScreenIntent(curious, true)')),
  // Security
  m('SEC-01', 'R8 minification disabled', f => edit(f, F.appBuild, 'isMinifyEnabled = true', 'isMinifyEnabled = false')),
  m('SEC-01', 'resource shrinking disabled', f => edit(f, F.appBuild, 'isShrinkResources = true', 'isShrinkResources = false')),
  m('SEC-02', 'signing keystore in repo', f => add(f, 'app/release.jks', null)),
  // Assembled at run time so secret scanners do not flag this test file.
  m('SEC-02', 'embedded API key literal', f => edit(f, F.headers, 'object NumaHeaders {', `object NumaHeaders {\n    private const val KEY = "${'AIza' + 'Sy' + 'x'.repeat(33)}"`)),
  m('SEC-03', 'mutable PendingIntent', f => edit(f, F.suggestion, 'PendingIntent.FLAG_IMMUTABLE)', 'PendingIntent.FLAG_MUTABLE)')),
  m('SEC-03', 'PendingIntent without FLAG_IMMUTABLE', f => edit(f, F.suggestion, 'PendingIntent.FLAG_IMMUTABLE)', '0)')),
  m('SEC-04', 'missing verification metadata', f => del(f, F.verification)),
  m('SEC-04', 'metadata verification disabled', f => edit(f, F.verification, '<verify-metadata>true</verify-metadata>', '<verify-metadata>false</verify-metadata>')),
  m('SEC-05', 'mavenLocal repository', f => edit(f, F.settings, '        mavenCentral()\n    }\n}\nrootProject', '        mavenCentral()\n        mavenLocal()\n    }\n}\nrootProject')),
  m('SEC-05', 'custom maven repository', f => edit(f, F.settings, '        gradlePluginPortal()', '        gradlePluginPortal()\n        maven { url = uri("https://example.org/repo") }')),
  m('SEC-05', 'project repositories allowed', f => edit(f, F.settings, '    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)\n', '')),
  homeAdd('SEC-06', 'WebView usage', 'fun w(c: Context) = WebView(c)'),
  homeAdd('SEC-07', 'cleartext http literal', 'const val URL = "http://api.example.invalid"'),
  homeAdd('SEC-08', 'custom TrustManager', 'object Trust : X509TrustManager { }'),
  homeAdd('SEC-09', 'external storage access', 'fun f(c: Context) = c.getExternalFilesDir(null)'),
  m('SEC-10', 'non-Keystore key provider', f => edit(f, F.dbKey, 'KeyStore.getInstance("AndroidKeyStore")', 'KeyStore.getInstance("PKCS12")')),
  // Network
  homeAdd('NET-01', 'hardcoded https host in Kotlin', 'const val URL = "https://api.example.invalid/v1/session"'),
  m('NET-01', 'hardcoded https host in prod BuildConfig', f => edit(f, F.appBuild, 'buildConfigField("String", "NUMA_API_URL", "\\"$apiUrl\\"")', 'buildConfigField("String", "NUMA_API_URL", "\\"https://api.example.invalid\\"")')),
  m('NET-01', 'missing https enforcement on numa.apiUrl', f => edit(f, F.appBuild, 'require(apiUrl.startsWith("https://")) { "numa.apiUrl must use https://" }', '')),
  m('NET-02', 'Origin header attached', f => edit(f, F.headers, '"X-Numa-Installation" to installation', '"X-Numa-Installation" to installation,\n        "Origin" to "https://example.org"')),
  m('NET-03', 'Authorization outside NumaHeaders', f => edit(f, F.api, 'return http.call("/v1/session")', 'val h = "Authorization"\n        return http.call("/v1/session")')),
  m('NET-04', 'undocumented route', f => edit(f, F.api, '"/v2/recommendations/step"', '"/v2/memory/sync"')),
  m('NET-04', 'nonexistent debug route', f => edit(f, F.api, '"/v2/recommendations/step"', '"/v2/debug/reset"')),
  m('NET-05', 'fingerprint with non-JsJson serializer', f => { edit(f, F.fingerprint, 'val text = JsJson.stringify(profile)', 'val text = Json.encodeToString(profile)'); edit(f, F.fingerprint, 'import net.maniacos.numa.core.model.json.JsJson\n', ''); }),
  m('NET-05', 'missing JsJson.stringify', f => edit(f, F.jsJson, 'fun stringify(value: Any?)', 'fun encode(value: Any?)')),
  m('NET-06', 'network call in receiver', f => edit(f, F.actionReceiver, 'outbox.store(', 'NumaApi(PlatformGraph.http(context), PlatformGraph.gate(context)).session()\n        outbox.store(')),
  m('NET-06', 'network import in tile', f => edit(f, F.tile, 'import net.maniacos.numa.core.designsystem.R', 'import net.maniacos.numa.core.designsystem.R\nimport okhttp3.OkHttpClient')),
  m('NET-07', 'missing readTimeout', f => edit(f, F.http, '.readTimeout(160, TimeUnit.SECONDS)', '')),
  homeAdd('NET-07', 'OkHttpClient.Builder outside NumaHttpClient', 'val c = OkHttpClient.Builder().build()'),
  // Architecture
  m('ARCH-01', 'disallowed module dependency', f => edit(f, F.homeBuild, 'implementation(project(":core:model"))', 'implementation(project(":core:model"))\n    implementation(project(":core:network"))')),
  m('ARCH-01', 'module missing from modules.json', f => edit(f, F.settings, '    ":app"', '    ":app",\n    ":feature:extra"')),
  m('ARCH-02', 'android import in core:model', f => edit(f, F.jsJson, 'object JsJson {', 'import android.util.JsonWriter\n\nobject JsJson {')),
  m('ARCH-02', 'system clock read in core:domain', f => edit(f, F.legalGate, 'fun allows(): Boolean = accepted() && now() > 0', 'fun allows(): Boolean = accepted() && System.currentTimeMillis() > 0')),
  m('ARCH-03', 'dynamic version in catalog', f => edit(f, F.catalog, 'activity = "1.13.0"', 'activity = "1.13.+"')),
  m('ARCH-03', 'hardcoded dependency version in script', f => edit(f, F.homeBuild, 'dependencies {', 'dependencies {\n    implementation("androidx.wear:wear:1.4.0")')),
  m('ARCH-04', 'module without numa.* convention plugin', f => edit(f, F.homeBuild, 'id("numa.android.feature")', 'id("com.android.library")')),
  m('ARCH-05', 'wrong applicationId', f => edit(f, F.appBuild, 'applicationId = "net.maniacos.numa"', 'applicationId = "org.example.numa"')),
  m('ARCH-05', 'suffix on prod flavor', f => edit(f, F.appBuild, 'create("prod") {\n            dimension = "server"', 'create("prod") {\n            dimension = "server"\n            applicationIdSuffix = ".prod"')),
  m('ARCH-06', 'development panel in main', f => add(f, `feature/home/${K}feature/home/DebugPanel.kt`, kt('feature.home', '@Composable fun DebugPanel() { }'))),
  homeAdd('ARCH-06', 'BuildConfig.DEBUG in main', 'fun d() = BuildConfig.DEBUG'),
  m('ARCH-07', 'feature imports another feature', f => edit(f, F.home, 'import net.maniacos.numa.core.designsystem.R', 'import net.maniacos.numa.core.designsystem.R\nimport net.maniacos.numa.feature.memory.MemoriesScreen')),
  m('ARCH-07', 'feature imports core:network', f => edit(f, F.home, 'import net.maniacos.numa.core.designsystem.R', 'import net.maniacos.numa.core.designsystem.R\nimport net.maniacos.numa.core.network.NumaApi')),
  m('ARCH-08', 'wrong minSdk', f => edit(f, F.logicKt, 'minSdk = 33', 'minSdk = 30')),
  m('ARCH-08', 'wrong targetSdk', f => edit(f, F.appBuild, 'targetSdk = 36', 'targetSdk = 34')),
  m('ARCH-08', 'wrong compileSdk', f => edit(f, F.logicKt, 'release(37)', 'release(36)')),
  // AI
  m('AI-02', 'AI label without report action', f => edit(f, F.recs, 'item { AiReportAction(onReport = onReport) }', '')),
  m('AI-03', 'notification without short AI label', f => edit(f, F.notification, '.setSubText(context.getString(R.string.ai_short_label))', '')),
  m('AI-03', 'tile without short AI label', f => edit(f, F.tile, 'getString(R.string.ai_short_label)', '"1"'))
];
