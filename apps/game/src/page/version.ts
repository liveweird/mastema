/// <reference types="vite/client" />
// The version that the build was released as. A release gives it to the build.

export function version(): string {
  const given: unknown = import.meta.env.VITE_MASTEMA_VERSION;
  return typeof given === 'string' && given !== '' ? given : 'development build';
}
