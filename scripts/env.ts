// Load .env.local for CLI scripts (Next.js loads it itself for the app).
for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch { /* file absent */ }
}
