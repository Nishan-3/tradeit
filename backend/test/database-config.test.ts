import assert from "node:assert/strict";
import test from "node:test";
import { databaseConfig } from "../src/config/db.js";

const internal = {
  NODE_ENV: "production",
  RENDER: "true",
  DATABASE_URL: "postgresql://app:placeholder@dpg-example-a/tradeit?sslmode=require",
  DB_SSLMODE: "render-internal",
};
const external = {
  ...internal,
  DATABASE_URL: "postgresql://app:placeholder@dpg-example-a.oregon-postgres.render.com/tradeit?sslmode=require",
  DB_SSLMODE: "verify-full",
};

test("Render private connections require TLS and strip the URL's SSL mode", () => {
  const config = databaseConfig(internal);
  assert.deepEqual(config.ssl, { rejectUnauthorized: false, minVersion: "TLSv1.2" });
  assert.equal(new URL(config.connectionString!).search, "");
});

test("Render private mode rejects public hosts, non-Render runtime, ports and overrides", () => {
  for (const env of [
    { ...internal, DATABASE_URL: external.DATABASE_URL },
    { ...internal, RENDER: undefined },
    { ...internal, DATABASE_URL: internal.DATABASE_URL.replace("/tradeit", ":9999/tradeit") },
    { ...internal, DATABASE_URL: internal.DATABASE_URL + "&host=example.com" },
    { ...internal, DB_TLS_SERVER_NAME: "example.com" },
  ]) assert.throws(() => databaseConfig(env));
});

test("external URL cannot downgrade certificate verification", () => {
  const config = databaseConfig(external);
  assert.deepEqual(config.ssl, { rejectUnauthorized: true });
  assert.equal(new URL(config.connectionString!).search, "");
  assert.throws(() => databaseConfig({ ...external, DATABASE_URL: external.DATABASE_URL.replace("require", "disable") }));
  assert.throws(() => databaseConfig({ ...external, NODE_TLS_REJECT_UNAUTHORIZED: "0" }));
  assert.throws(() => databaseConfig({ ...external, DB_SSLMODE: "disable" }));
});
