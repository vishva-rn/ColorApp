#!/bin/bash
# ColorApp release AAB (JDK 17, EAS upload keystore from signing/). Log kept inside the project so a reboot can't wipe it.
cd /Users/mac/Documents/vishva/ColorApp/android
export JAVA_HOME=/Users/mac/.gradle/jdks/eclipse_adoptium-17-x86_64-os_x.2/jdk-17.0.20.1+1/Contents/Home
export ANDROID_HOME=$HOME/Library/Android/sdk
export PATH=$JAVA_HOME/bin:/usr/local/bin:$PATH
export NODE_ENV=production
L=/Users/mac/Documents/vishva/ColorApp/release/build.log
pkill -f "GradleDaemon" 2>/dev/null
./gradlew bundleRelease --no-daemon > $L 2>&1
echo "EXIT=$?" >> $L
