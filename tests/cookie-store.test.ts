import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createCookieStore } from "../src/cookie-store.js";

describe("cookie store", () => {
  it("writes and reads cookies with restrictive file permissions", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "xcli-cookies-"));
    const cookiePath = path.join(dir, "cookies.json");
    const store = createCookieStore(cookiePath);

    await store.write([{ key: "auth_token", value: "secret", domain: ".x.com" }]);

    await expect(store.read()).resolves.toEqual(["auth_token=secret; Domain=.twitter.com"]);

    const stat = await fs.stat(cookiePath);
    expect(stat.mode & 0o777).toBe(0o600);
  });

  it("reports whether cookie file exists", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "xcli-cookies-"));
    const store = createCookieStore(path.join(dir, "cookies.json"));

    await expect(store.exists()).resolves.toBe(false);

    await store.write([{ name: "ct0", value: "csrf" }]);

    await expect(store.exists()).resolves.toBe(true);
  });

  it("normalizes x.com cookie exports to twitter.com for the installed cookie backend", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "xcli-cookies-"));
    const store = createCookieStore(path.join(dir, "cookies.json"));

    await store.write([{ name: "ct0", value: "csrf", domain: ".x.com", path: "/" }]);

    await expect(store.read()).resolves.toEqual(["ct0=csrf; Domain=.twitter.com; Path=/"]);
  });
});
