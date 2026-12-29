import '../global.css'
import { Stack } from 'one'

export default function Layout() {
  // Android draws a title bar only when asked; iOS draws one by default.
  return (
    <Stack screenOptions={{ headerShown: true }}>
      <Stack.Screen name="index" options={{ title: 'Home' }} />
      <Stack.Screen name="test" options={{ title: 'Test' }} />
      <Stack.Screen name="tabs" options={{ headerShown: false }} />
      <Stack.Screen name="native" options={{ title: 'Native module' }} />
    </Stack>
  )
}
