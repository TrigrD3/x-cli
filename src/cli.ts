#!/usr/bin/env node
import { realpathSync } from "node:fs";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Command, Option } from "commander";
import "dotenv/config";
import { z } from "zod";
import { BackendClient, type BackendMode } from "./backend-client.js";
import { BrowserXClient, clearBrowserProfile, importBrowserCookiesFile } from "./browser-client.js";
import { createCookieStore } from "./cookie-store.js";
import { CliError } from "./errors.js";
import { loadMedia } from "./media.js";
import { writeJson } from "./output.js";
import { TwitterCookieClient, type SearchModeOption } from "./twitter-cookie-client.js";
import type { XClient } from "./x-client.js";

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

const CookieImportSchema = z.union([
  z.string().transform((value) => value.split(";").map((part) => part.trim()).filter(Boolean)),
  z.array(z.union([z.string(), CookieObjectSchema])),
]);

export function buildProgram(client?: XClient): Command {
  const program = new Command();
  const getClient = () => client ?? createDefaultClient(program.opts<{ backend: BackendMode }>().backend);

  program
    .name("xcli")
    .description("Automate X from a local CLI")
    .version("0.1.0")
    .addOption(new Option("--backend <backend>", "Backend to use").choices(["auto", "cookie", "api", "browser"]).default("auto"))
    .showHelpAfterError();

  const auth = program.command("auth").description("Manage cookie-backed authentication");

  auth
    .command("login")
    .description("Log in with account credentials and cache session cookies")
    .requiredOption("--username <username>", "X username")
    .requiredOption("--password <password>", "X password")
    .option("--email <email>", "X account email, if challenged")
    .action(async (options: { username: string; password: string; email?: string }) => {
      await getClient().login(options);
      writeJson({ ok: true });
    });

  auth
    .command("browser-login")
    .description("Open a persistent browser profile and wait for X login")
    .action(async () => {
      const browser = new BrowserXClient({ store: createCookieStore() });
      await browser.login();
      writeJson({ ok: true });
    });

  auth
    .command("browser-status")
    .description("Check the persistent browser profile login status")
    .action(async () => {
      const browser = new BrowserXClient({ store: createCookieStore() });
      writeJson(await browser.status());
    });

  auth
    .command("browser-clear")
    .description("Remove the persistent browser profile")
    .action(async () => {
      await clearBrowserProfile();
      writeJson({ ok: true });
    });

  auth
    .command("browser-import-cookies")
    .description("Import exported browser cookies directly into the persistent browser profile")
    .argument("<file>", "Cookie JSON file")
    .action(async (file: string) => {
      const count = await importBrowserCookiesFile(file);
      writeJson({ ok: true, count });
    });

  auth
    .command("import-cookies")
    .description("Import browser cookies from a JSON file")
    .argument("<file>", "Cookie JSON file")
    .action(async (file: string) => {
      const cookies = CookieImportSchema.parse(JSON.parse(await fs.readFile(file, "utf8")));
      await getClient().importCookies(cookies);
      writeJson({ ok: true, count: cookies.length });
    });

  auth
    .command("import-env")
    .description("Import auth_token and ct0 from environment or .env into the cookie store")
    .action(async () => {
      const cookies = cookiesFromEnv();
      await getClient().importCookies(cookies);
      writeJson({ ok: true, count: cookies.length });
    });

  auth
    .command("status")
    .description("Check whether cached cookies exist and still look valid")
    .action(async () => {
      writeJson(await getClient().status());
    });

  auth
    .command("clear")
    .description("Remove cached session cookies")
    .action(async () => {
      await getClient().clearAuth();
      writeJson({ ok: true });
    });

  const tweet = program.command("tweet").description("Read and write tweets");

  tweet
    .command("create")
    .description("Create a tweet, reply, or quote tweet")
    .requiredOption("--text <text>", "Tweet text")
    .option("--reply-to <tweetId>", "Tweet ID to reply to")
    .option("--quote <tweetId>", "Tweet ID to quote")
    .option("--media <file...>", "Media files to attach")
    .action(async (options: { text: string; replyTo?: string; quote?: string; media?: string[] }) => {
      writeJson(await getClient().createTweet({
        text: options.text,
        replyTo: options.replyTo,
        quoteTweetId: options.quote,
        media: loadMedia(options.media),
      }));
    });

  tweet
    .command("get")
    .description("Get a tweet by ID")
    .requiredOption("--id <tweetId>", "Tweet ID")
    .action(async (options: { id: string }) => {
      writeJson(await getClient().getTweet(options.id));
    });

  tweet
    .command("search")
    .description("Search tweets")
    .requiredOption("--query <query>", "Search query")
    .option("--limit <number>", "Maximum results", parsePositiveInt, 20)
    .addOption(new Option("--mode <mode>", "Search mode").choices(["latest", "top"]).default("latest"))
    .action(async (options: { query: string; limit: number; mode: SearchModeOption }) => {
      writeJson(await getClient().searchTweets(options));
    });

  tweet
    .command("like")
    .description("Like a tweet")
    .requiredOption("--id <tweetId>", "Tweet ID")
    .action(async (options: { id: string }) => {
      writeJson(await getClient().likeTweet(options.id));
    });

  tweet
    .command("retweet")
    .description("Retweet a tweet")
    .requiredOption("--id <tweetId>", "Tweet ID")
    .action(async (options: { id: string }) => {
      writeJson(await getClient().retweet(options.id));
    });

  tweet
    .command("delete")
    .description("Delete a tweet")
    .requiredOption("--id <tweetId>", "Tweet ID")
    .action(async (options: { id: string }) => {
      writeJson(await getClient().deleteTweet(options.id));
    });

  const user = program.command("user").description("Read profiles and timelines");

  user
    .command("get")
    .description("Get a user profile by username")
    .requiredOption("--username <username>", "X username")
    .action(async (options: { username: string }) => {
      writeJson(await getClient().getProfile(options.username));
    });

  user
    .command("me")
    .description("Get the authenticated user's profile")
    .action(async () => {
      writeJson(await getClient().me());
    });

  user
    .command("tweets")
    .description("Get a user's tweets")
    .requiredOption("--username <username>", "X username")
    .option("--limit <number>", "Maximum results", parsePositiveInt, 20)
    .action(async (options: { username: string; limit: number }) => {
      writeJson(await getClient().userTweets(options.username, options.limit));
    });

  user
    .command("liked")
    .description("Get a user's liked tweets")
    .requiredOption("--username <username>", "X username")
    .option("--limit <number>", "Maximum results", parsePositiveInt, 20)
    .action(async (options: { username: string; limit: number }) => {
      writeJson(await getClient().likedTweets(options.username, options.limit));
    });

  user
    .command("followers")
    .description("Get followers by numeric user ID")
    .requiredOption("--user-id <userId>", "Numeric X user ID")
    .option("--limit <number>", "Maximum results", parsePositiveInt, 20)
    .action(async (options: { userId: string; limit: number }) => {
      writeJson(await getClient().followers(options.userId, options.limit));
    });

  user
    .command("following")
    .description("Get following by numeric user ID")
    .requiredOption("--user-id <userId>", "Numeric X user ID")
    .option("--limit <number>", "Maximum results", parsePositiveInt, 20)
    .action(async (options: { userId: string; limit: number }) => {
      writeJson(await getClient().following(options.userId, options.limit));
    });

  user
    .command("follow")
    .description("Follow a user by username")
    .requiredOption("--username <username>", "X username")
    .action(async (options: { username: string }) => {
      writeJson(await getClient().follow(options.username));
    });

  program
    .command("trends")
    .description("Get current X trends")
    .action(async () => {
      writeJson(await getClient().trends());
    });

  const list = program.command("list").description("Read and manage X lists");

  list
    .command("tweets")
    .description("Fetch tweets from a list")
    .requiredOption("--id <listId>", "List ID")
    .option("--limit <number>", "Maximum results", parsePositiveInt, 20)
    .action(async (options: { id: string; limit: number }) => {
      writeJson(await getClient().listTweets(options.id, options.limit));
    });

  list
    .command("create")
    .description("Create a list")
    .requiredOption("--name <name>", "List name")
    .option("--description <description>", "List description")
    .option("--private", "Create a private list")
    .action(async (options: { name: string; description?: string; private?: boolean }) => {
      writeJson(await getClient().createList(options));
    });

  list
    .command("delete")
    .description("Delete a list")
    .requiredOption("--id <listId>", "List ID")
    .action(async (options: { id: string }) => {
      writeJson(await getClient().deleteList(options.id));
    });

  const listMember = list.command("member").description("Manage list members");

  listMember
    .command("add")
    .description("Add a user to a list")
    .requiredOption("--list-id <listId>", "List ID")
    .requiredOption("--user-id <userId>", "Numeric user ID")
    .action(async (options: { listId: string; userId: string }) => {
      writeJson(await getClient().addListMember(options));
    });

  listMember
    .command("remove")
    .description("Remove a user from a list")
    .requiredOption("--list-id <listId>", "List ID")
    .requiredOption("--user-id <userId>", "Numeric user ID")
    .action(async (options: { listId: string; userId: string }) => {
      writeJson(await getClient().removeListMember(options));
    });

  const dm = program.command("dm").description("Direct messages");

  dm
    .command("send")
    .description("Send a direct message")
    .requiredOption("--user-id <userId>", "Recipient user ID")
    .requiredOption("--text <text>", "Message text")
    .action(async (options: { userId: string; text: string }) => {
      writeJson(await getClient().sendDirectMessage(options));
    });

  return program;
}

function createDefaultClient(backend: BackendMode): XClient {
  const store = createCookieStore();
  return new BackendClient(
    backend,
    new TwitterCookieClient({ store }),
    undefined,
    () => new BrowserXClient({ store }),
  );
}

function cookiesFromEnv(): string[] {
  const authToken = process.env.auth_token ?? process.env.AUTH_TOKEN ?? process.env.X_AUTH_TOKEN;
  const ct0 = process.env.ct0 ?? process.env.CT0 ?? process.env.X_CT0;

  if (!authToken || !ct0) {
    throw new CliError("Missing auth_token and ct0. Add them to .env or export AUTH_TOKEN and CT0.");
  }

  return [
    `auth_token=${authToken}; Domain=.twitter.com; Path=/; Secure; HttpOnly`,
    `ct0=${ct0}; Domain=.twitter.com; Path=/; Secure`,
  ];
}

function parsePositiveInt(value: string): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new CliError(`Expected a positive integer, got ${value}`);
  }

  return parsed;
}

const isMain = () => {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]);
  } catch {
    return false;
  }
};

if (isMain()) {
  buildProgram()
    .parseAsync(process.argv)
    .catch((error: unknown) => {
      if (error instanceof z.ZodError) {
        process.stderr.write(`Invalid input: ${error.message}\n`);
        process.exitCode = 1;
        return;
      }

      if (error instanceof CliError) {
        process.stderr.write(`${error.message}\n`);
        process.exitCode = error.exitCode;
        return;
      }

      if (error instanceof Error) {
        process.stderr.write(`${error.message}\n`);
        process.exitCode = 1;
        return;
      }

      process.stderr.write("Unknown error\n");
      process.exitCode = 1;
    });
}
