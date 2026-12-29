import type { OneProjectOptions } from 'one'
import { appIdentity } from './app.identity'

export default {
  app: {
    name: appIdentity.name,
    icon: { source: './public/app-icon.png', backgroundColor: '#000000' },
  },
  web: { defaultRenderMode: 'ssg' },
  // silo assigns WEB_PORT per worktree.
  server: { port: Number(process.env.WEB_PORT ?? 8081) },
  native: {
    app: {
      splash: { source: './public/splash.png', backgroundColor: '#000000', width: 200 },
      ios: {
        bundleId: appIdentity.id,
        // `one test --target ios` can only drive a build with diagnostics;
        // scripts/verify.ts sets this, and other builds leave them out.
        diagnostics: process.env.APP_DIAGNOSTICS === '1',
      },
      android: { applicationId: appIdentity.id },
    },
  },
} satisfies OneProjectOptions
