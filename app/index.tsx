import { Redirect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import ReadySlide from '@/components/onboarding/ReadySlide';
import { maybeShowStartupAd } from '@/lib/ads';
import { getOnboardingPrefs } from '@/lib/onboarding-prefs';

export default function Index() {
  const router = useRouter();
  const [completed, setCompleted] = useState<boolean | null>(null);
  const openingHome = useRef(false);
  const openHome = useCallback(() => {
    if (openingHome.current) return;
    openingHome.current = true;
    void maybeShowStartupAd().finally(() => router.replace('/(tabs)'));
  }, [router]);

  useEffect(() => {
    let active = true;

    void getOnboardingPrefs().then((prefs) => {
      if (active) setCompleted(prefs.completed);
    });

    return () => {
      active = false;
    };
  }, []);

  if (completed === null) return null;

  return completed ? <ReadySlide onFinished={openHome} /> : <Redirect href="/onboarding" />;
}
