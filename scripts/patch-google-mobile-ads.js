const fs = require('node:fs');
const path = require('node:path');

// AdMob 17 passes nullable ReadableMap strings to RN 0.83's non-null reject code.
const target = path.join(
  path.dirname(require.resolve('react-native-google-mobile-ads/package.json')),
  'android/src/main/java/io/invertase/googlemobileads/ReactNativeGoogleMobileAdsNativeModule.kt',
);
const source = fs.readFileSync(target, 'utf8');
const patched = source.replaceAll(
  'promise.reject(error.getString("code"), error.getString("message"), error)',
  'promise.reject(error.getString("code") ?: "internal-error", error.getString("message"), error)',
);
if (patched !== source) {
  fs.writeFileSync(target, patched);
  console.log('Applied Google Mobile Ads Promise.reject compatibility fix.');
}
