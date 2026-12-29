// The native app's identity. `bun run setup` rewrites both values; one.config.ts
// and scripts/verify.ts read them from here.
export const appIdentity = {
  // The display name, and the Xcode and Android app name.
  name: 'TemplateApp',
  // iOS bundle id and Android application id.
  id: 'dev.template.app',
} as const
