import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { databaseStartupError } from "../src/config/startupError.js";

test("startup failures identify the check without logging configuration values", () => {
  const secret = "private-test-marker";
  const base = {
    PATH: process.env.PATH,
    DOTENV_CONFIG_PATH: "/dev/null",
    NODE_ENV: "production",
    RENDER: "true",
    DB_SSLMODE: "render-internal",
    DATABASE_URL: `postgresql://app:${secret}@dpg-example-a/tradeit`,
    PORT: "10000",
    APP_ORIGINS: "https://tradeit.example",
    BETA_INVITE_CODE: secret.repeat(3),
    CLOUDINARY_CLOUD_NAME: "test",
    CLOUDINARY_API_KEY: secret,
    CLOUDINARY_API_SECRET: secret
  };
  for (const [env, expected] of [
    [{ DATABASE_URL: `broken-${secret}` }, /\[database configuration\].*Invalid DATABASE_URL/],
    [{ RENDER: "" }, /\[database configuration\].*RENDER=true/],
    [{ PORT: "bad" }, /\[release environment\].*Invalid PORT/],
    [{ BETA_INVITE_CODE: secret }, /\[release environment\].*BETA_INVITE_CODE/],
    [{ APP_ORIGINS: `http://${secret}.example` }, /\[application configuration\].*APP_ORIGINS/],
    [{ CLOUDINARY_API_KEY: "" }, /\[application configuration\].*CLOUDINARY_API_KEY/]
  ] as const) {
    const run = spawnSync(process.execPath, ["--import", "tsx", "src/server.ts"], {
      env: { ...base, ...env }, encoding: "utf8", timeout: 5000
    });
    assert.equal(run.status, 1, run.stderr);
    assert.match(run.stderr, expected);
    assert.ok(!`${run.stdout}${run.stderr}`.includes(secret));
  }
});

test("database diagnostics classify known failures and discard driver details", () => {
  for (const [code, expected] of [
    ["ENOTFOUND", /hostname/],
    ["ECONNREFUSED", /connection failed/],
    ["28P01", /authentication failed/],
    ["3D000", /does not exist/],
    ["42501", /denied access/],
    ["ERR_TLS_CERT_ALTNAME_INVALID", /TLS negotiation/],
    ["unknown", /connection or readiness query failed/]
  ] as const) {
    const diagnostic = databaseStartupError({ code, message: "secret-driver-detail" });
    assert.match(diagnostic.message, expected);
    assert.ok(!diagnostic.message.includes("secret-driver-detail"));
  }
});
