#!/bin/bash
# Verify the release AAB: version from the artifact, signing cert vs EAS keystore, shipped code, copy + sha256.
cd /Users/mac/Documents/vishva/ColorApp
J=/Users/mac/.gradle/jdks/eclipse_adoptium-17-x86_64-os_x.2/jdk-17.0.20.1+1/Contents/Home
A=android/app/build/outputs/bundle/release/app-release.aab
ls -la $A
echo "== version (from AAB manifest)"
unzip -p $A base/manifest/AndroidManifest.xml > /tmp/m.pb
python3 - <<'EOF'
d = open("/tmp/m.pb", "rb").read()
for key in (b"versionCode", b"versionName", b"package"):
    i = d.find(key); j = d.find(b"\x1a", i); n = d[j + 1]
    print(key.decode(), "=", d[j + 2:j + 2 + n].decode(errors="replace"))
EOF
echo "== signature files"
unzip -l $A | grep -E "META-INF/[A-Za-z0-9_-]+\.(RSA|SF|EC|DSA)$"
SIG=$(unzip -l $A | grep -oE "META-INF/[A-Za-z0-9_-]+\.(RSA|EC|DSA)$" | head -1)
rm -rf /tmp/sigchk && mkdir /tmp/sigchk && unzip -qo $A "$SIG" -d /tmp/sigchk
echo "== AAB cert"; "$J/bin/keytool" -printcert -file "/tmp/sigchk/$SIG" | grep -E "Owner|SHA1:|SHA256:"
SP=$(grep ^storePassword= signing/keystore.properties | cut -d= -f2-); AL=$(grep ^keyAlias= signing/keystore.properties | cut -d= -f2-)
echo "== EAS keystore"; "$J/bin/keytool" -list -v -keystore signing/colorapp-upload.jks -storepass "$SP" -alias "$AL" | grep -E "SHA1:|SHA256:"
echo "== shipped code (bundle strings)"
for s in "ZoomableCanvas" "MAX Ads" "drawing_palette" "Color by Number"; do printf "  %-18s %s\n" "$s" "$(unzip -p $A base/assets/index.android.bundle | grep -c "$s")"; done
echo "== native ABIs"; unzip -l $A | grep -oE "base/lib/[^/]+/" | sort -u
mkdir -p release
cp $A release/ColorApp-v1.1-vc11-release.aab
shasum -a 256 $A release/ColorApp-v1.1-vc11-release.aab
ls -la release/ColorApp-v1.1-vc11-release.aab
