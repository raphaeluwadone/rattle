function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Missing required env var ${name}`)
  return value
}

export const config = {
  port: Number(process.env.PORT ?? 8788),
  databaseUrl: required('DATABASE_URL'),
  webOrigin: required('WEB_ORIGIN'),
  isProduction: process.env.NODE_ENV === 'production',
}
