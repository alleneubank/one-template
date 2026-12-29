import { Tabs } from 'one'

type IconProps = { size: number; focused: boolean }

function tabIcon(path: string) {
  return function TabIcon({ size, focused }: IconProps) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill={focused ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth={2}
        strokeLinejoin="round"
      >
        <path d={path} />
      </svg>
    )
  }
}

const HomeIcon = tabIcon('M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z')
const ProfileIcon = tabIcon('M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0z')
const SettingsIcon = tabIcon('M4 5h9v4H4zM15 15h5v4h-5zM13 7h7M4 17h11')

export default function TabsLayout() {
  return (
    <Tabs>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: HomeIcon }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: ProfileIcon }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: SettingsIcon }} />
    </Tabs>
  )
}
