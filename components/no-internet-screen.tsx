import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

interface NoInternetScreenProps {
  onTryAgain: () => Promise<void>;
}

export default function NoInternetScreen({ onTryAgain }: NoInternetScreenProps) {
  const [checking, setChecking] = useState(false);

  async function tryAgain() {
    setChecking(true);
    try {
      await onTryAgain();
    } finally {
      setChecking(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-[#F7F2EF]">
      <View className="flex-1 items-center justify-center px-6">
        <View className="mb-4 h-16 w-16 items-center justify-center rounded-full bg-white" accessible={false}>
          <Ionicons name="cloud-offline-outline" size={32} color="#3A3A3A" />
        </View>
        <Text accessibilityRole="header" className="mb-2 text-center text-[28px] text-[#3A3A3A]" style={{ fontFamily: 'Fraunces-Regular' }}>
          No internet connection
        </Text>
        <Text className="mb-6 text-center font-poppins text-sm text-[#575757]">
          Check your connection and try again.
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: checking, busy: checking }}
          disabled={checking}
          onPress={tryAgain}
          className="min-h-[44px] justify-center rounded-full bg-[#3A3A3A] px-8 py-3"
        >
          <Text className="text-center font-poppins-medium text-sm text-white">
            {checking ? 'Checking…' : 'Try Again'}
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}
