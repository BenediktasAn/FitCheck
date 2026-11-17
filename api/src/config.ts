function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === "") throw new Error(`Missing environment variable ${name}`);
  return value;
}

const isTest = process.env.NODE_ENV === "test";

export const config = {
  port: Number(process.env.API_PORT ?? 4000),
  host: process.env.API_HOST ?? "127.0.0.1",
  databaseUrl: process.env.DATABASE_URL ?? "",
  redisUrl: process.env.REDIS_URL ?? "redis://127.0.0.1:6379/0",
  jwtSecret: required("JWT_SECRET", isTest ? "test-secret-test-secret-test-secret" : undefined),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? "7d",
  encryptionKey: required("DATA_ENCRYPTION_KEY", isTest ? Buffer.alloc(32, 7).toString("base64") : undefined),
  mlServiceUrl: process.env.ML_SERVICE_URL ?? "http://127.0.0.1:8000",
  internalToken: required("INTERNAL_SERVICE_TOKEN", isTest ? "internal-test-token" : undefined),
  corsOrigin: (process.env.CORS_ORIGIN ?? "http://localhost:5173").split(","),
  smtp: {
    host: process.env.SMTP_HOST ?? "",
    port: Number(process.env.SMTP_PORT ?? 587),
    user: process.env.SMTP_USER ?? "",
    pass: process.env.SMTP_PASS ?? "",
    from: process.env.SMTP_FROM ?? "FitCheck <no-reply@fitcheck.local>"
  },
  appUrl: process.env.APP_URL ?? "http://localhost:5173",
  schedulerEnabled: process.env.SCHEDULER_ENABLED !== "false"
};
