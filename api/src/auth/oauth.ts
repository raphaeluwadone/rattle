import { createHash } from 'node:crypto'
import { z } from 'zod'

export type ProviderName = 'google' | 'atlassian'
export const PROVIDER_NAMES: ProviderName[] = ['google', 'atlassian']

export interface OAuthProfile {
  id: string
  email: string
  emailVerified: boolean
}

export interface OAuthProvider {
  authorizeUrl(p: { state: string; codeVerifier: string; redirectUri: string }): string
  /** Exchanges the callback code for an access token. */
  exchange(p: { code: string; codeVerifier: string; redirectUri: string }): Promise<string>
  profile(accessToken: string): Promise<OAuthProfile>
}

export interface ClientCredentials {
  clientId: string
  clientSecret: string
}

type Fetch = typeof fetch

const tokenResponse = z.object({ access_token: z.string().min(1) })

async function readJson<T extends z.ZodType>(res: Response, schema: T, what: string): Promise<z.infer<T>> {
  if (!res.ok) throw new Error(`${what} failed with ${res.status}`)
  return schema.parse(await res.json())
}

const s256 = (verifier: string) => createHash('sha256').update(verifier).digest('base64url')

export function googleProvider({ clientId, clientSecret }: ClientCredentials, fetchFn: Fetch = fetch): OAuthProvider {
  const userinfo = z.object({ sub: z.string(), email: z.string(), email_verified: z.boolean() })
  return {
    authorizeUrl: ({ state, codeVerifier, redirectUri }) => {
      const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
      url.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'openid email',
        state,
        code_challenge: s256(codeVerifier),
        code_challenge_method: 'S256',
        prompt: 'select_account',
      }).toString()
      return url.toString()
    },
    exchange: async ({ code, codeVerifier, redirectUri }) => {
      const res = await fetchFn('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          code_verifier: codeVerifier,
          redirect_uri: redirectUri,
          client_id: clientId,
          client_secret: clientSecret,
        }),
      })
      return (await readJson(res, tokenResponse, 'Google token exchange')).access_token
    },
    profile: async (accessToken) => {
      const res = await fetchFn('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { authorization: `Bearer ${accessToken}` },
      })
      const u = await readJson(res, userinfo, 'Google userinfo')
      return { id: u.sub, email: u.email, emailVerified: u.email_verified }
    },
  }
}

/** Atlassian 3LO. No PKCE support, so this relies on `state` plus the client secret. */
export function atlassianProvider({ clientId, clientSecret }: ClientCredentials, fetchFn: Fetch = fetch): OAuthProvider {
  const me = z.object({ account_id: z.string(), email: z.string(), email_verified: z.boolean().optional() })
  return {
    authorizeUrl: ({ state, redirectUri }) => {
      const url = new URL('https://auth.atlassian.com/authorize')
      url.search = new URLSearchParams({
        audience: 'api.atlassian.com',
        client_id: clientId,
        scope: 'read:me',
        redirect_uri: redirectUri,
        state,
        response_type: 'code',
        prompt: 'consent',
      }).toString()
      return url.toString()
    },
    exchange: async ({ code, redirectUri }) => {
      const res = await fetchFn('https://auth.atlassian.com/oauth/token', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'authorization_code',
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: redirectUri,
        }),
      })
      return (await readJson(res, tokenResponse, 'Atlassian token exchange')).access_token
    },
    profile: async (accessToken) => {
      const res = await fetchFn('https://api.atlassian.com/me', { headers: { authorization: `Bearer ${accessToken}` } })
      const u = await readJson(res, me, 'Atlassian /me')
      // /me doesn't document email_verified; Atlassian verifies addresses at signup, so only an explicit false counts.
      return { id: u.account_id, email: u.email, emailVerified: u.email_verified !== false }
    },
  }
}

export type ProviderFactory = (creds: ClientCredentials) => OAuthProvider

const FACTORIES: Record<ProviderName, ProviderFactory> = {
  google: (c) => googleProvider(c),
  atlassian: (c) => atlassianProvider(c),
}

export type OAuthRegistry = ReturnType<typeof createOAuthRegistry>

/** Configured providers. Credentials entered at runtime live only in this process's memory. */
export function createOAuthRegistry(
  initial: Partial<Record<ProviderName, ClientCredentials>> = {},
  factories: Record<ProviderName, ProviderFactory> = FACTORIES,
) {
  const providers: Partial<Record<ProviderName, OAuthProvider>> = {}
  const creds: Partial<Record<ProviderName, ClientCredentials>> = {}
  const configure = (name: ProviderName, c: ClientCredentials) => {
    providers[name] = factories[name](c)
    creds[name] = c
  }
  for (const name of PROVIDER_NAMES) {
    const c = initial[name]
    if (c) configure(name, c)
  }
  return {
    get: (name: ProviderName) => providers[name],
    /** Raw client credentials, for integrations that call the provider's APIs beyond sign-in. */
    credentials: (name: ProviderName) => creds[name],
    configured: () => PROVIDER_NAMES.filter((n) => providers[n]),
    configure,
  }
}
