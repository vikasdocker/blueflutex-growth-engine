export interface AppEnv {
  Bindings: { DB: D1Database; ASSETS: Fetcher; SESSION_SECRET: string; FRONTEND_URL?: string; GOOGLE_OAUTH_CLIENT_JSON?: string; GOOGLE_SERVICE_ACCOUNT_JSON?: string; CORS_ORIGIN?: string; APP_ORIGIN?: string; ENVIRONMENT?: string; AI_PROVIDER_URL?: string; AI_API_KEY?: string; ZYNX_API_URL?: string; ZYNX_MODEL?: string; GITHUB_TOKEN?: string; CLOUDFLARE_API_TOKEN?: string; };
  Variables: { user: { id: string; email: string; role: string }; };
}
