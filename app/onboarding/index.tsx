import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useRef, useState } from 'react';
import { Alert, View } from 'react-native';

import CategorySlide from '@/components/onboarding/CategorySlide';
import PracticeDrawingSlide from '@/components/onboarding/PracticeDrawingSlide';
import ReadySlide from '@/components/onboarding/ReadySlide';
import WelcomeSlide from '@/components/onboarding/WelcomeSlide';
import { markOnboardingCompleted } from '@/lib/onboarding-prefs';
import { trackLinkrunnerEvent } from '@/lib/linkrunner';
import { trackEvent } from '@/lib/rybbit';

export default function Onboarding() {
  const router = useRouter();
  const [step, setStep] = useState<'welcome' | 'practice' | 'category' | 'quote'>('welcome');
  const selectedCategory = useRef<string | undefined>(undefined);
  const finishing = useRef(false);
  const openHome = useCallback(() => router.replace('/(tabs)'), [router]);

  async function finish() {
    if (finishing.current) return;
    finishing.current = true;

    try {
      const artCategory = selectedCategory.current;
      await markOnboardingCompleted(artCategory ? { artCategory } : undefined);
      trackEvent('onboarding_completed', { art_category: artCategory ?? null });
      trackLinkrunnerEvent('tutorial_complete');
    } catch (error) {
      console.error('[onboarding] Could not save completion', error);
      finishing.current = false;
      Alert.alert('Could not save onboarding', 'Please try again.');
      return;
    }

    setStep('quote');
  }

  if (step === 'quote') return <ReadySlide onFinished={openHome} />;

  return (
    <View className="flex-1 bg-screen">
      <StatusBar style="dark" />
      {step === 'welcome' ? (
        <WelcomeSlide onNext={() => setStep('practice')} />
      ) : step === 'practice' ? (
        <PracticeDrawingSlide onContinue={() => setStep('category')} />
      ) : (
        <CategorySlide
          onNext={finish}
          onSkip={finish}
          onSelectCategory={(artCategory) => { selectedCategory.current = artCategory; }}
        />
      )}
    </View>
  );
}
