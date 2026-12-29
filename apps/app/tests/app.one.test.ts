import { expect, open, test } from 'one/test'

const languages = { web: 'TypeScript', ios: 'Swift', android: 'Kotlin' } as const

for (const target of ['web', 'ios', 'android'] as const) {
  test(
    `home opens the native module screen on ${target}`,
    async () => {
      const app = await open('/')
      await expect(app.getByTestId('title')).toHaveText('Hello world, from One')
      await app.clock.settle()
      await app.screenshot('home')

      await app.getByTestId('native-link').tap()
      await expect(app.getByTestId('native-title')).toHaveText(`Hello from ${languages[target]}`)
      await app.clock.settle()
      await app.screenshot('native')
    },
    { targets: [target] },
  )
}
