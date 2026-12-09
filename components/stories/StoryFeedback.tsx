import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

export default function StoryFeedback({ loading, error, empty, retry, dark = false }: { loading: boolean; error: boolean; empty?: string; retry: () => void; dark?: boolean }) {
  if (loading) return <ActivityIndicator style={styles.box} color={dark ? '#E2E8D8' : '#75619D'} accessibilityLabel="Loading stories" />;
  if (error) return <View style={styles.box}>
    <Text style={[styles.text, dark && styles.lightText]}>Couldn’t load the story. Your saved drawings are safe.</Text>
    <Pressable accessibilityRole="button" onPress={retry} style={styles.button}><Text style={styles.label}>Try again</Text></Pressable>
  </View>;
  return empty ? <Text style={[styles.box, styles.text, dark && styles.lightText]}>{empty}</Text> : null;
}
const styles = StyleSheet.create({
  box: { marginVertical: 28, paddingHorizontal: 20, alignItems: 'center' },
  text: { fontFamily: 'Poppins-Regular', textAlign: 'center', color: '#756E7A', fontSize: 14 },
  lightText: { color: '#E2E8D8' },
  button: { backgroundColor: '#75619D', borderRadius: 24, paddingHorizontal: 24, paddingVertical: 12, marginTop: 16 },
  label: { color: '#FFFFFF', fontFamily: 'Poppins-Medium' },
});
