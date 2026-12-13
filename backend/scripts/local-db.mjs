// Starts a throwaway local PostgreSQL for development (no install needed).
// Data is kept in backend/.localdb. Stop with Ctrl+C.
// DATABASE_URL=postgresql://postgres:postgres@localhost:5433/health
import EmbeddedPostgres from "embedded-postgres";
import fs from "node:fs";

const dir = new URL("../.localdb", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const pg = new EmbeddedPostgres({ databaseDir: dir, user: "postgres", password: "postgres", port: 5433, persistent: true });

const fresh = !fs.existsSync(dir);
if (fresh) await pg.initialise();
await pg.start();
if (fresh) await pg.createDatabase("health");
console.log("Local Postgres running: postgresql://postgres:postgres@localhost:5433/health");

const stop = async () => { await pg.stop(); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
setInterval(() => {}, 1 << 30);
