#!/bin/bash
# Verify the release AAB: version from the artifact, signing cert vs EAS keystore, shipped code, copy + sha256.
cd /Users/mac/Desktop/E2E/ColorApp || exit 1
J=/Users/mac/.gradle/jdks/eclipse_adoptium-17-x86_64-os_x.2/jdk-17.0.20.1+1/Contents/Home
A=android/app/build/outputs/bundle/release/app-release.aab
OUT=release/ColorApp-v1.3-vc14-release.aab
ls -la $A
echo "== version (from AAB manifest)"
unzip -p $A base/manifest/AndroidManifest.xml > /tmp/m.pb
python3 - <<'EOF'
import re
d = open("/tmp/m.pb", "rb").read()
for key in (b"versionName", b"package"):
    i = d.find(key); j = d.find(b"\x1a", i); n = d[j + 1]
    print(key.decode(), "=", d[j + 2:j + 2 + n].decode(errors="replace"))
# versionCode is stored as a compiled int: find the attribute and read the varint after the 0x30 tag
i = d.find(b"versionCode")
seg = d[i:i + 80]
k = seg.find(b"\x1a")
print("versionCode string =", seg[k + 2:k + 2 + seg[k + 1]].decode(errors="replace"))
EOF
echo "== signature files"
unzip -l $A | grep -E "META-INF/[A-Za-z0-9_-]+\.(RSA|SF|EC|DSA)$"
SIG=$(unzip -l $A | grep -oE "META-INF/[A-Za-z0-9_-]+\.(RSA|EC|DSA)$" | head -1)
rm -rf /tmp/sigchk && mkdir /tmp/sigchk && unzip -qo $A "$SIG" -d /tmp/sigchk
echo "== AAB cert"; "$J/bin/keytool" -printcert -file "/tmp/sigchk/$SIG" | grep -E "SHA1:|SHA256:"
echo "== debug keystore (must differ)"; "$J/bin/keytool" -list -v -keystore android/app/debug.keystore -storepass android 2>/dev/null | grep -m1 "SHA1:"
echo "== shipped code (bundle strings)"
B=$(unzip -l $A | grep -oE "base/assets/index.android.bundle")
for s in drawing_complete_interstitial drawing_complete_back drawing_save_interstitial drawingCompletionCount mystery_drawing_reward ad_reward_granted drawing_abandoned onboarding_completed "event sent" ad_shown; do
  printf "  %-30s %s\n" "$s" "$(unzip -p $A "$B" | grep -c "$s")"
done
echo "== native ABIs"; unzip -l $A | grep -oE "base/lib/[^/]+/" | sort -u
cp $A $OUT
shasum -a 256 $A $OUT
ls -la $OUT
