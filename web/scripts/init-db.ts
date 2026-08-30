process.loadEnvFile(".env.local");

async function main() {
  const { db, ensureDb } = await import("../src/lib/db-core");
  await ensureDb();
  const result = await db().query<{
    database: string;
    connected_at: Date;
  }>("SELECT current_database() AS database, now() AS connected_at");
  const row = result.rows[0];
  console.log(
    `Neon ready: ${row.database} at ${row.connected_at.toISOString()}`,
  );
  await db().end();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
