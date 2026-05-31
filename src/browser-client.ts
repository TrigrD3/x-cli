import os from "node:os";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium, type BrowserContext, type Cookie, type Page } from "playwright";
import { CliError, UnsupportedOperationError } from "./errors.js";
import type { CookieInput, CookieStore } from "./cookie-store.js";
import type { CreateTweetInput, XClient } from "./x-client.js";

export interface BrowserClientOptions {
  store: CookieStore;
  profileDir?: string;
  headless?: boolean;
}

export class BrowserXClient implements XClient {
  private readonly store: CookieStore;
  private readonly profileDir: string;
  private readonly headless: boolean;

  constructor(options: BrowserClientOptions) {
    this.store = options.store;
    this.profileDir = options.profileDir ?? defaultBrowserProfilePath();
    this.headless = options.headless ?? process.env.XCLI_BROWSER_HEADLESS !== "false";
  }

  async login(): Promise<void> {
    const context = await this.launchContext();
    try {
      const page = await this.firstPage(context);
      await page.goto("https://x.com/home", { waitUntil: "domcontentloaded" });
      await this.waitForLoggedInSession(context, page, 300_000);
    } finally {
      await context.close();
    }
  }

  async importCookies(cookies: CookieInput[]): Promise<void> {
    void cookies;
    await this.store.write(cookies);
  }

  async status(): Promise<unknown> {
    const context = await this.launchContext();
    try {
      const page = await this.firstPage(context);
      await page.goto("https://x.com/home", { waitUntil: "domcontentloaded" });
      const loggedIn = await this.hasLoggedInSession(context, page);

      return {
        backend: "browser",
        profileDir: this.profileDir,
        loggedIn,
      };
    } finally {
      await context.close();
    }
  }

  async clearAuth(): Promise<void> {
    await this.store.clear();
    throw new UnsupportedOperationError("browser auth clear", `remove ${this.profileDir} to clear the persistent browser profile`);
  }

  async createTweet(input: CreateTweetInput): Promise<unknown> {
    if (input.media?.length) {
      throw new UnsupportedOperationError("browser tweet media", "browser backend currently supports text tweets and replies only");
    }

    const context = await this.launchContext();
    try {
      const page = await this.firstPage(context);
      const url = buildIntentTweetUrl(input);
      await page.goto(url, { waitUntil: "domcontentloaded" });

      const editor = page.locator('[data-testid="tweetTextarea_0"], div[role="textbox"][data-testid^="tweetTextarea"]').first();
      await editor.waitFor({ timeout: 30_000 }).catch(() => {
        throw new CliError("Browser is not logged in to X. Run: node dist/cli.js --backend browser auth browser-login");
      });

      await editor.fill(input.text).catch(async () => {
        await editor.click();
        await page.keyboard.press(process.platform === "darwin" ? "Meta+A" : "Control+A");
        await page.keyboard.insertText(input.text);
      });
      await page.locator('[data-testid="tweetButton"], [data-testid="tweetButtonInline"]').first().click({ timeout: 30_000 });
      const posted = await waitForPostCompletion(page);
      if (!posted) {
        const toastText = await page.locator('[data-testid="toast"], [role="alert"]').first().innerText({ timeout: 1_000 }).catch(() => "");
        const suffix = toastText ? ` Last visible message: ${toastText}` : "";
        throw new CliError(`Could not confirm that X posted the tweet.${suffix}`);
      }

      return { ok: true, backend: "browser", url };
    } finally {
      await context.close();
    }
  }

  async getTweet(): Promise<never> {
    throw unsupportedRead("tweet get");
  }

  async searchTweets(): Promise<never> {
    throw unsupportedRead("tweet search");
  }

  async likeTweet(): Promise<never> {
    throw unsupportedWrite("tweet like");
  }

  async retweet(): Promise<never> {
    throw unsupportedWrite("tweet retweet");
  }

  async deleteTweet(id: string): Promise<unknown> {
    const context = await this.launchContext();
    try {
      const page = await this.firstPage(context);
      const url = `https://x.com/i/web/status/${id}`;
      await page.goto(url, { waitUntil: "domcontentloaded" });

      const tweetElement = page.locator('[data-testid="tweet"]').first();
      await tweetElement.waitFor({ timeout: 30_000 }).catch(() => {
        throw new CliError("Browser is not logged in to X or tweet not found. Run: node dist/cli.js auth browser-login");
      });

      const caret = tweetElement.locator('[data-testid="caret"]').first();
      await caret.waitFor({ timeout: 5_000 });
      await caret.click();

      const deleteOption = page.locator('role=menuitem', { hasText: 'Delete' }).first();
      await deleteOption.waitFor({ timeout: 5_000 });
      await deleteOption.click();

      const confirmButton = page.locator('[data-testid="confirmationSheetConfirm"]').first();
      await confirmButton.waitFor({ timeout: 5_000 });
      await confirmButton.click();

      // Wait for deletion or navigation to complete
      await page.waitForTimeout(3000);

      return { ok: true, backend: "browser", id };
    } finally {
      await context.close();
    }
  }

  async getProfile(): Promise<never> {
    throw unsupportedRead("user get");
  }

  async me(): Promise<never> {
    throw unsupportedRead("user me");
  }

  async userTweets(username: string, limit: number): Promise<unknown[]> {
    const context = await this.launchContext();
    try {
      const page = await this.firstPage(context);
      const url = `https://x.com/${username}`;
      await page.goto(url, { waitUntil: "domcontentloaded" });

      // Wait for the timeline container to load
      await page.waitForSelector('[data-testid="tweet"]', { timeout: 30000 }).catch(() => {
        // No tweets loaded
      });

      const tweetsMap = new Map<string, { id: string; text: string; username: string; url: string }>();
      let previousCount = 0;
      let scrollAttempts = 0;

      while (tweetsMap.size < limit && scrollAttempts < 10) {
        const tweetElements = page.locator('[data-testid="tweet"]');
        const count = await tweetElements.count();

        for (let i = 0; i < count; i++) {
          const tweetEl = tweetElements.nth(i);
          
          // Extract text
          const textEl = tweetEl.locator('[data-testid="tweetText"]').first();
          const text = await textEl.innerText().catch(() => "");
          
          // Extract ID from status link
          const links = tweetEl.locator('a[href*="/status/"]');
          const linkCount = await links.count();
          let id = "";
          for (let j = 0; j < linkCount; j++) {
            const href = await links.nth(j).getAttribute("href");
            if (href) {
              const match = href.match(/\/status\/(\d+)/);
              if (match) {
                id = match[1];
                break;
              }
            }
          }

          if (id && !tweetsMap.has(id)) {
            tweetsMap.set(id, {
              id,
              text,
              username,
              url: `https://x.com/${username}/status/${id}`,
            });
            if (tweetsMap.size >= limit) {
              break;
            }
          }
        }

        if (tweetsMap.size >= limit) {
          break;
        }

        if (tweetsMap.size === previousCount && scrollAttempts > 3) {
          break;
        }

        previousCount = tweetsMap.size;
        await page.evaluate(() => window.scrollBy(0, window.innerHeight));
        await page.waitForTimeout(2000);
        scrollAttempts++;
      }

      return Array.from(tweetsMap.values());
    } finally {
      await context.close();
    }
  }

  async likedTweets(): Promise<never> {
    throw unsupportedRead("user liked");
  }

  async followers(): Promise<never> {
    throw unsupportedRead("user followers");
  }

  async following(): Promise<never> {
    throw unsupportedRead("user following");
  }

  async follow(): Promise<never> {
    throw unsupportedWrite("user follow");
  }

  async trends(): Promise<never> {
    throw unsupportedRead("trends");
  }

  async listTweets(): Promise<never> {
    throw unsupportedRead("list tweets");
  }

  async sendDirectMessage(): Promise<never> {
    throw unsupportedWrite("dm send");
  }

  async createList(): Promise<never> {
    throw unsupportedWrite("list create");
  }

  async deleteList(): Promise<never> {
    throw unsupportedWrite("list delete");
  }

  async addListMember(): Promise<never> {
    throw unsupportedWrite("list member add");
  }

  async removeListMember(): Promise<never> {
    throw unsupportedWrite("list member remove");
  }

  private async launchContext(): Promise<BrowserContext> {
    return chromium.launchPersistentContext(this.profileDir, {
      headless: this.headless,
      viewport: { width: 1280, height: 900 },
    });
  }

  private async firstPage(context: BrowserContext): Promise<Page> {
    return context.pages()[0] ?? await context.newPage();
  }

  private async waitForLoggedInSession(context: BrowserContext, page: Page, timeoutMs: number): Promise<void> {
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
      if (await this.hasLoggedInSession(context, page)) {
        return;
      }

      await page.waitForTimeout(1_000);
    }

    throw new CliError("Timed out waiting for X login. Complete login in the opened browser window and run auth browser-login again.");
  }

  private async hasLoggedInSession(context: BrowserContext, page: Page): Promise<boolean> {
    const cookies = await context.cookies(["https://x.com", "https://twitter.com"]);
    const hasSessionCookies = cookies.some((cookie) => cookie.name === "auth_token") &&
      cookies.some((cookie) => cookie.name === "ct0");

    return hasSessionCookies && !isLoginUrl(page.url());
  }
}

export function defaultBrowserProfilePath(): string {
  return path.join(os.homedir(), ".x-cli-local", "browser-profile");
}

export async function clearBrowserProfile(profileDir = defaultBrowserProfilePath()): Promise<void> {
  await fs.rm(profileDir, { recursive: true, force: true });
}

export async function importBrowserCookiesFile(file: string, profileDir = defaultBrowserProfilePath()): Promise<number> {
  const raw = JSON.parse(await fs.readFile(file, "utf8")) as unknown;
  const cookies = browserCookiesFromExport(raw);
  const context = await chromium.launchPersistentContext(profileDir, {
    headless: process.env.XCLI_BROWSER_HEADLESS === "true",
    viewport: { width: 1280, height: 900 },
  });

  try {
    await context.addCookies(cookies);
  } finally {
    await context.close();
  }

  return cookies.length;
}

export function buildIntentTweetUrl(input: CreateTweetInput): string {
  const url = new URL("https://x.com/intent/tweet");
  url.searchParams.set("text", input.text);

  if (input.replyTo) {
    url.searchParams.set("in_reply_to", input.replyTo);
  }

  if (input.quoteTweetId) {
    url.searchParams.set("url", `https://x.com/i/web/status/${input.quoteTweetId}`);
  }

  return url.toString();
}

export function browserCookiesFromStoredCookies(storedCookies: string[]): Cookie[] {
  const cookies: Cookie[] = [];

  for (const storedCookie of storedCookies) {
    const parsed = parseStoredCookie(storedCookie);
    if (!parsed) {
      continue;
    }

    cookies.push(parsed);

    if (parsed.domain === ".twitter.com") {
      cookies.push({ ...parsed, domain: ".x.com" });
    }
  }

  return cookies;
}

export function browserCookiesFromExport(raw: unknown): Cookie[] {
  if (typeof raw === "string") {
    return browserCookiesFromStoredCookies(raw.split(";").map((part) => part.trim()).filter(Boolean));
  }

  if (!Array.isArray(raw)) {
    throw new CliError("Browser cookie export must be a cookie string or an array of cookie objects.");
  }

  const cookies: Cookie[] = [];
  for (const item of raw) {
    if (typeof item === "string") {
      cookies.push(...browserCookiesFromStoredCookies([item]));
      continue;
    }

    if (!isCookieExportObject(item)) {
      throw new CliError("Browser cookie export contains an invalid cookie object.");
    }

    const cookie = browserCookieFromExportObject(item);
    cookies.push(cookie);
    cookies.push(...duplicateBrowserCookieDomains(cookie));
  }

  return dedupeCookies(cookies);
}

function parseStoredCookie(storedCookie: string): Cookie | null {
  const parts = storedCookie.split(";").map((part) => part.trim()).filter(Boolean);
  const [nameValue, ...attributes] = parts;
  const separatorIndex = nameValue.indexOf("=");

  if (separatorIndex < 1) {
    return null;
  }

  const cookie: Cookie = {
    name: nameValue.slice(0, separatorIndex),
    value: nameValue.slice(separatorIndex + 1),
    domain: ".x.com",
    path: "/",
    expires: -1,
    httpOnly: false,
    secure: false,
    sameSite: "Lax",
  };

  for (const attribute of attributes) {
    const [rawName, ...rawValueParts] = attribute.split("=");
    const name = rawName.toLowerCase();
    const value = rawValueParts.join("=");

    if (name === "domain" && value) {
      cookie.domain = value;
    } else if (name === "path" && value) {
      cookie.path = value;
    } else if (name === "secure") {
      cookie.secure = true;
    } else if (name === "httponly") {
      cookie.httpOnly = true;
    }
  }

  return cookie;
}

interface CookieExportObject {
  name?: string;
  key?: string;
  value: string;
  domain?: string;
  path?: string;
  expirationDate?: number;
  expires?: number;
  session?: boolean;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: string;
}

function isCookieExportObject(value: unknown): value is CookieExportObject {
  return typeof value === "object" && value !== null && "value" in value;
}

function browserCookieFromExportObject(input: CookieExportObject): Cookie {
  const name = input.name ?? input.key;
  if (!name) {
    throw new CliError("Browser cookie object must include name or key.");
  }

  return {
    name,
    value: input.value,
    domain: input.domain ?? ".x.com",
    path: input.path ?? "/",
    expires: input.session ? -1 : input.expirationDate ?? input.expires ?? -1,
    httpOnly: input.httpOnly ?? false,
    secure: input.secure ?? false,
    sameSite: normalizeSameSite(input.sameSite),
  };
}

function duplicateBrowserCookieDomains(cookie: Cookie): Cookie[] {
  if (cookie.domain === ".x.com") {
    return [{ ...cookie, domain: ".twitter.com" }];
  }

  if (cookie.domain === "x.com") {
    return [{ ...cookie, domain: "twitter.com" }];
  }

  if (cookie.domain === ".twitter.com") {
    return [{ ...cookie, domain: ".x.com" }];
  }

  if (cookie.domain === "twitter.com") {
    return [{ ...cookie, domain: "x.com" }];
  }

  return [];
}

function normalizeSameSite(sameSite?: string): "Strict" | "Lax" | "None" {
  const normalized = sameSite?.toLowerCase();

  if (normalized === "strict") {
    return "Strict";
  }

  if (normalized === "no_restriction" || normalized === "none") {
    return "None";
  }

  return "Lax";
}

function dedupeCookies(cookies: Cookie[]): Cookie[] {
  const byKey = new Map<string, Cookie>();

  for (const cookie of cookies) {
    byKey.set(`${cookie.name};${cookie.domain};${cookie.path}`, cookie);
  }

  return [...byKey.values()];
}

function unsupportedRead(operation: string): UnsupportedOperationError {
  return new UnsupportedOperationError(operation, "browser backend currently supports posting tweets and replies only");
}

function unsupportedWrite(operation: string): UnsupportedOperationError {
  return new UnsupportedOperationError(operation, "browser backend currently supports posting tweets and replies only");
}

function isLoginUrl(url: string): boolean {
  return url.includes("/i/jf/onboarding") || url.includes("mode=login") || url.includes("/login");
}

async function waitForPostCompletion(page: Page): Promise<boolean> {
  const editor = page.locator('[data-testid="tweetTextarea_0"], div[role="textbox"][data-testid^="tweetTextarea"]').first();
  const button = page.locator('[data-testid="tweetButton"], [data-testid="tweetButtonInline"]').first();

  return Promise.race([
    editor.waitFor({ state: "hidden", timeout: 20_000 }).then(() => true).catch(() => false),
    button.waitFor({ state: "hidden", timeout: 20_000 }).then(() => true).catch(() => false),
    page.waitForURL((url) => !url.toString().includes("/intent/"), { timeout: 20_000 }).then(() => true).catch(() => false),
  ]);
}
