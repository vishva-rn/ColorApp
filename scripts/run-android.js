const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

require('./patch-google-mobile-ads');

const root = path.resolve(__dirname, '..');
const env = { ...process.env };

// The Gradle launcher needs Java before it can read org.gradle.java.home.
if (!env.JAVA_HOME) {
  const propertiesPath = path.join(root, 'android', 'gradle.properties');
  const properties = fs.existsSync(propertiesPath)
    ? fs.readFileSync(propertiesPath, 'utf8')
    : '';
  const javaHome = properties.match(/^\s*org\.gradle\.java\.home\s*=\s*(.+?)\s*$/m)?.[1];
  if (javaHome && fs.existsSync(path.join(javaHome, 'bin', 'java'))) {
    env.JAVA_HOME = javaHome;
  }
}

const result = spawnSync(
  process.execPath,
  [require.resolve('expo/bin/cli'), 'run:android', ...process.argv.slice(2)],
  { cwd: root, env, stdio: 'inherit' },
);

if (result.error) {
  console.error(result.error.message);
}
process.exit(result.status ?? 1);
