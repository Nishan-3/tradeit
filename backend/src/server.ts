import "dotenv/config";
import { databaseStartupError, StartupError } from "./config/startupError.js";

let closePool: (() => Promise<void>) | undefined;
let stage = "database configuration";
try {
  const { pool } = await import("./config/db.js");
  closePool = () => pool.end();
  stage = "release environment";
  const { validateStartup, verifyDatabase } = await import("./config/release.js");
  const port = validateStartup();
  stage = "application configuration";
  const { createApp } = await import("./app.js");
  const app = createApp();
  if (process.env.NODE_ENV === "production") {
    stage = "database readiness";
    await verifyDatabase();
  }

  stage = "HTTP bind";
  const server = app.listen(port, "0.0.0.0", () => console.log(`Server listening on port ${port}`));
  server.requestTimeout = 60_000;
  server.headersTimeout = 15_000;
  server.on("error", (error: NodeJS.ErrnoException) => {
    const detail = error.code === "EADDRINUSE" ? "PORT is already in use." : "Could not listen on PORT.";
    console.error(`Startup failed [HTTP bind]. ${detail}`);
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
} catch (error) {
  const detail = error instanceof StartupError ? error.message
    : stage === "database readiness" ? databaseStartupError(error).message
      : "Unexpected startup error.";
  console.error(`Startup failed [${stage}]. ${detail}`);
  process.exitCode = 1;
  await closePool?.().catch(() => console.error("Database pool cleanup failed."));
}
