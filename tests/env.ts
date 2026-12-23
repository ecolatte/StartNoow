// Browser tests write business records. Require an explicit target and isolated credentials.
export function requiredEnv(name: string): string {
  const value = process.env[name]
  if (!value?.trim()) throw new Error(`Set ${name} for an isolated StartNoow E2E environment`)
  return value
}
