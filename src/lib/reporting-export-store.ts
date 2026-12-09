import { Pool } from "pg";

let exportPool: Pool | undefined;

// Reporting reads cannot consume the connection slots used by form intake.
export function getReportingExportPool() {
  if (!exportPool) {
    const url = new URL(process.env.NATIVE_FORMS_DATABASE_URL ?? "");
    for (const key of ["sslmode", "sslcert", "sslkey", "sslrootcert"]) url.searchParams.delete(key);
    const local = process.env.NODE_ENV !== "production" && ["localhost", "127.0.0.1"].includes(url.hostname);
    exportPool = new Pool({
      connectionString: url.toString(), ssl: local ? false : { rejectUnauthorized: true },
      max: 1, connectionTimeoutMillis: 1000, idleTimeoutMillis: 1000,
      statement_timeout: 3000, allowExitOnIdle: true,
      options: "-c default_transaction_read_only=on",
    });
    exportPool.on("error", () => console.error("Optional reporting export unavailable"));
  }
  return exportPool;
}
