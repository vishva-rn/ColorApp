import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import 'react-native-reanimated';
import '../global.css';

import AdLoadingOverlay from '@/components/ad-loading-overlay';
import NoInternetScreen from '@/components/no-internet-screen';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { InternetConnectionContext, useNetworkConnectivity } from '@/hooks/use-network-connectivity';
import { initializeAds } from '@/lib/ads';
import { flushCatalogCompletions, hasCachedCatalog, refreshColorCatalog } from '@/lib/color-catalog';
import { checkDataVersion } from '@/lib/data-cache';
import { initRybbit, trackScreen } from '@/lib/rybbit';
import { trackInstallAttribution } from '@/lib/install-attribution';
import { watchGoogleAdsAttribution } from '@/lib/linkrunner';
import * as Clarity from "@microsoft/react-native-clarity";
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { AppState, BackHandler, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

const CLARITY_PROJECT_ID = 'w5rh6c64rd'; // Replace with your Clarity project ID

export const unstable_settings = {
  anchor: '(tabs)',
};

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const { isConnected, refreshConnectivity } = useNetworkConnectivity();
  const offline = isConnected === false && !hasCachedCatalog();

  useEffect(() => {
    if (isConnected === false) return;
    const sync = async () => {
      await checkDataVersion();
      await refreshColorCatalog();
      await flushCatalogCompletions();
    };
    void sync();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void sync();
    });
    return () => subscription.remove();
  }, [isConnected]);

  useEffect(() => {
    if (!offline) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, [offline]);

  useEffect(() => {
    if (isConnected !== false) void initializeAds();
  }, [isConnected]);

  // Rybbit analytics: init once at startup (iOS / Android sites picked in lib/rybbit.ts), then a screen view per route.
  const pathname = usePathname();
  useEffect(() => {
    void initRybbit();
    // Apple Ads -> Rybbit: one install_attribution event per install (iOS only, runs in the background).
    void trackInstallAttribution();
  }, []);
  useEffect(() => {
    if (pathname) void trackScreen(pathname);
  }, [pathname]);
  // Linkrunner + Google Ads -> Rybbit: one install_attribution_google event per install (no-op without a token).
  useEffect(() => watchGoogleAdsAttribution(), []);

  const [loaded, error] = useFonts({
    'Poppins-Regular': require('../assets/fonts/Poppins-Regular.ttf'),
    'Poppins-Medium': require('../assets/fonts/Poppins-Medium.ttf'),
    'Poppins-SemiBold': require('../assets/fonts/Poppins-SemiBold.ttf'),
    'Poppins-Bold': require('../assets/fonts/Poppins-Bold.ttf'),
    'Poppins-Light': require('../assets/fonts/Poppins-Light.ttf'),
    'Mersin-Regular': require('../assets/fonts/Fontspring-DEMO-mersin-regular.otf'),
    'Mersin-Medium': require('../assets/fonts/Fontspring-DEMO-mersin-medium.otf'),
    'Mersin-Bold': require('../assets/fonts/Fontspring-DEMO-mersin-bold.otf'),
    'Mersin-BoldItalic': require('../assets/fonts/Fontspring-DEMO-mersin-bolditalic.otf'),
    'Mersin-SemiBold': require('../assets/fonts/Fontspring-DEMO-mersin-semibold.otf'),
    'Mersin-Light': require('../assets/fonts/Fontspring-DEMO-mersin-light.otf'),
    'Mersin-ThinItalic': require('../assets/fonts/Fontspring-DEMO-mersin-thinitalic.otf'),
    'Mersin-MediumItalic': require('../assets/fonts/Fontspring-DEMO-mersin-mediumitalic.otf'),
    'Fraunces-Regular': require('../assets/fonts/Fraunces_72pt-Regular.ttf'),
  });

  useEffect(() => {
    if (loaded || error) {
      SplashScreen.hideAsync();
    }
  }, [loaded, error]);

  // Initialize Microsoft Clarity for session recording and analytics
  useEffect(() => {
    Clarity.initialize(CLARITY_PROJECT_ID, {
      logLevel: Clarity.LogLevel.None,
    });
  }, []);

  if (!loaded && !error) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <InternetConnectionContext.Provider value={isConnected}>
        <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
          <View
            style={offline ? styles.hidden : styles.navigation}
          >
            <Stack initialRouteName="index" screenOptions={{ headerShown: false }}>
              <Stack.Screen name="index" />
              <Stack.Screen
                name="onboarding"
                options={{
                  gestureEnabled: false,
                }}
              />
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="achievements" />
              <Stack.Screen name="event" />
              <Stack.Screen name="story" />
              <Stack.Screen
                name="drawing/index"
                options={{
                  gestureEnabled: false,
                }}
              />
              <Stack.Screen name="create/text-to-draw" />
              <Stack.Screen name="create/photo-to-draw" />
              <Stack.Screen name="drawing/selection" />
              <Stack.Screen name="modal" options={{ presentation: 'modal', title: 'Modal', headerShown: true }} />
            </Stack>
            <StatusBar style="auto" />
          </View>
          {offline && (
            <View style={styles.offline} accessibilityViewIsModal>
              <StatusBar style="dark" />
              <NoInternetScreen onTryAgain={refreshConnectivity} />
            </View>
          )}
          <AdLoadingOverlay />
        </ThemeProvider>
      </InternetConnectionContext.Provider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  navigation: { flex: 1 },
  hidden: { display: 'none' },
  offline: { flex: 1, backgroundColor: '#F7F2EF' },
});
