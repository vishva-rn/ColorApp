# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# react-native-reanimated
-keep class com.swmansion.reanimated.** { *; }
-keep class com.facebook.react.turbomodule.** { *; }

# Add any project specific keep options here:

# react-native-skia
-keep class com.shopify.reactnative.skia.** { *; }
-keep class com.shopify.reactnative.** { *; }

# react-native-gesture-handler
-keep class com.swmansion.gesturehandler.** { *; }
-keep class com.swmansion.gesturehandler.react.** { *; }

# react-native-svg
-keep class com.horcrux.svg.** { *; }

# react-native-screens
-keep class com.swmansion.rnscreens.** { *; }

# Hermes
-keep class com.facebook.hermes.unicode.** { *; }
-keep class com.facebook.jni.** { *; }

# AppLovin MAX (release R8): keep SDK, ignore optional Amazon privacypass classes it references
-keep class com.applovin.** { *; }
-dontwarn com.applovin.**
-dontwarn com.amazon.privacypass.**
