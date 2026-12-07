import "dotenv/config";
import { createApp } from "./app.js";
import { pool } from "./config/db.js";
import { validateStartup, verifyDatabase } from "./config/release.js";

try {
  const port = validateStartup();
  const app = createApp();
  if (process.env.NODE_ENV === "production") await verifyDatabase();

  const server = app.listen(port, "0.0.0.0", () => console.log(`Server listening on port ${port}`));
  server.requestTimeout = 60_000;
  server.headersTimeout = 15_000;
  server.on("error", () => {
    console.error("HTTP server failed");
    void pool.end().finally(() => { process.exitCode = 1; });
  });

  let stopping = false;
  function shutdown() {
    if (stopping) return;
    stopping = true;
    const deadline = setTimeout(() => {
      console.error("Shutdown deadline exceeded");
      process.exit(1);
    }, 15_000).unref();
    server.close((error) => {
      void pool.end().then(() => {
        clearTimeout(deadline);
        if (error) process.exitCode = 1;
      }, () => {
        clearTimeout(deadline);
        process.exitCode = 1;
      });
    });
  }

  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
} catch {
  console.error("Startup failed. Check release environment settings and database readiness.");
  await pool.end();
  process.exitCode = 1;
}
