// Environment types for Cloudflare Workers

export interface Env {
  DB: D1Database;
  ENVIRONMENT: string;
  JWT_SECRET?: string;
}

export interface JwtPayload {
  userId: string;
  email: string;
  iat?: number;
  exp?: number;
}
