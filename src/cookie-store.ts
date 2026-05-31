import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { CliError } from "./errors.js";

const CookieObjectSchema = z.object({
  key: z.string().optional(),
  name: z.string().optional(),
  value: z.string(),
  domain: z.string().optional(),
  path: z.string().optional(),
  expires: z.number().optional(),
  httpOnly: z.boolean().optional(),
  secure: z.boolean().optional(),
  sameSite: z.string().optional(),
});

const CookieInputSchema = z.union([z.string(), CookieObjectSchema]);
const CookieArraySchema = z.array(CookieInputSchema);

export type CookieInput = z.infer<typeof CookieInputSchema>;
export type StoredCookie = string;

export interface CookieStore {
  path: string;
  read(): Promise<StoredCookie[]>;
  write(cookies: CookieInput[]): Promise<void>;
  clear(): Promise<void>;
  exists(): Promise<boolean>;
}

export function defaultCookiePath(): string {
  return path.join(os.homedir(), ".x-cli-local", "cookies.json");
}

export function createCookieStore(cookiePath = defaultCookiePath()): CookieStore {
  return {
    path: cookiePath,
    async read() {
      try {
        const raw = await fs.readFile(cookiePath, "utf8");
        return normalizeCookies(CookieArraySchema.parse(JSON.parse(raw)));
      } catch (error) {
        if (isNodeError(error) && error.code === "ENOENT") {
          throw new CliError(`No cookies found at ${cookiePath}. Run auth login or auth import-cookies first.`);
        }

        if (error instanceof z.ZodError) {
          throw new CliError(`Invalid cookie file at ${cookiePath}: ${error.message}`);
        }

        throw error;
      }
    },
    async write(cookies) {
      const parsed = normalizeCookies(CookieArraySchema.parse(cookies));
      await fs.mkdir(path.dirname(cookiePath), { recursive: true, mode: 0o700 });
      await fs.writeFile(cookiePath, `${JSON.stringify(parsed, null, 2)}\n`, { mode: 0o600 });
    },
    async clear() {
      try {
        await fs.unlink(cookiePath);
      } catch (error) {
        if (!isNodeError(error) || error.code !== "ENOENT") {
          throw error;
        }
      }
    },
    async exists() {
      try {
        await fs.access(cookiePath);
        return true;
      } catch (error) {
        if (isNodeError(error) && error.code === "ENOENT") {
          return false;
        }

        throw error;
      }
    },
  };
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}

export function normalizeCookies(cookies: CookieInput[]): StoredCookie[] {
  return cookies.map((cookie) => {
    if (typeof cookie === "string") {
      return cookie;
    }

    const name = cookie.name ?? cookie.key;
    if (!name) {
      throw new CliError("Cookie object must include name or key");
    }

    const parts = [`${name}=${cookie.value}`];

    if (cookie.domain) {
      parts.push(`Domain=${normalizeCookieDomain(cookie.domain)}`);
    }

    if (cookie.path) {
      parts.push(`Path=${cookie.path}`);
    }

    if (cookie.secure) {
      parts.push("Secure");
    }

    if (cookie.httpOnly) {
      parts.push("HttpOnly");
    }

    return parts.join("; ");
  });
}

function normalizeCookieDomain(domain: string): string {
  return domain === ".x.com" || domain === "x.com" ? ".twitter.com" : domain;
}
