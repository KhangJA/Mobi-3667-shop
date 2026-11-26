import dotenv from 'dotenv';
import { z } from 'zod';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env from backend root or workspace root
if (process.env.NODE_ENV !== 'test') {
  dotenv.config({ path: path.resolve(__dirname, '../../.env') });
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.string().default('5000').transform(Number),
  HOST: z.string().default('0.0.0.0'),
  CORS_ORIGIN: z.string().default('*'),
  // Database configuration: if DATABASE_URL is provided, use pg to connect (e.g. Supabase Postgres)
  // Otherwise, use @electric-sql/pglite embedded Postgres for 100% zero-config local run
  DATABASE_URL: z.string().optional(),
  PG_DATA_DIR: z.string().default('./.pgdata'),
  
  // JWT
  JWT_SECRET: z.string().default('mobi_ecommerce_super_secure_jwt_secret_key_2026'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  ENABLE_DEMO_ACCOUNTS: z.enum(['true', 'false']).default('false').transform(v => v === 'true'),
  PUBLIC_APP_URL: z.string().url().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z.enum(['true', 'false']).default('false').transform(v => v === 'true'),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().optional(),
  
  // Auth mode: 'local' (backend handles bcrypt + JWT) or 'supabase' (validates Supabase Auth JWT)
  AUTH_PROVIDER: z.enum(['local', 'supabase']).default('local'),
  SUPABASE_URL: z.string().optional(),
  SUPABASE_ANON_KEY: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),

  // Shipping default fee
  DEFAULT_SHIPPING_FEE: z.string().default('0').transform(Number),

  // Dual-Engine AI RAG (Gemini Long-Context Digester + Groq LPU Ultra-Fast Responder)
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
  GROQ_API_KEY: z.string().optional(),
  GROQ_MODEL: z.string().default('openai/gpt-oss-120b')
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.format());
  process.exit(1);
}

export const env = parsed.data;

if (env.NODE_ENV === 'production' && (
  env.JWT_SECRET === 'mobi_ecommerce_super_secure_jwt_secret_key_2026' || env.JWT_SECRET.length < 32
)) {
  throw new Error('Production requires a private JWT_SECRET of at least 32 characters.');
}
