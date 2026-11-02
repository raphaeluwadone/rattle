function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Missing required env var ${name}`)
  return value
}

function credentials(prefix: string) {
  const clientId = process.env[`${prefix}_CLIENT_ID`]
  const clientSecret = process.env[`${prefix}_CLIENT_SECRET`]
  return clientId && clientSecret ? { clientId, clientSecret } : null
}

export const config = {
  port: Number(process.env.PORT ?? 8788),
  databaseUrl: required('DATABASE_URL'),
  webOrigin: required('WEB_ORIGIN'),
  /** 32 bytes, base64. Encrypts integration tokens at rest. */
  encryptionKey: required('ENCRYPTION_KEY'),
  isProduction: process.env.NODE_ENV === 'production',
  google: credentials('GOOGLE'),
  atlassian: credentials('ATLASSIAN'),
}
