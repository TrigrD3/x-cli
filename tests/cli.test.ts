import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildProgram } from "../src/cli.js";
import { UnsupportedOperationError } from "../src/errors.js";
import type { XClient } from "../src/x-client.js";

describe("CLI n8n operation mapping", () => {
  beforeEach(() => {
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  });

  it("maps tweet create with reply option to createTweet", async () => {
    const client = fakeClient({ createTweet: vi.fn(async () => ({ ok: true })) });
    const program = buildProgram(client);

    await program.parseAsync(["node", "xcli", "tweet", "create", "--text", "hello", "--reply-to", "42"]);

    expect(client.createTweet).toHaveBeenCalledWith({
      text: "hello",
      replyTo: "42",
      quoteTweetId: undefined,
      media: [],
    });
  });

  it("maps tweet delete to deleteTweet", async () => {
    const client = fakeClient({ deleteTweet: vi.fn(async () => ({ deleted: true })) });
    const program = buildProgram(client);

    await program.parseAsync(["node", "xcli", "tweet", "delete", "--id", "42"]);

    expect(client.deleteTweet).toHaveBeenCalledWith("42");
  });

  it("maps direct message create to sendDirectMessage", async () => {
    const client = fakeClient({ sendDirectMessage: vi.fn(async () => ({ sent: true })) });
    const program = buildProgram(client);

    await program.parseAsync(["node", "xcli", "dm", "send", "--user-id", "123", "--text", "hello"]);

    expect(client.sendDirectMessage).toHaveBeenCalledWith({ userId: "123", text: "hello" });
  });

  it("imports auth_token and ct0 from environment as browser cookies", async () => {
    const originalAuthToken = process.env.auth_token;
    const originalCt0 = process.env.ct0;
    process.env.auth_token = "auth";
    process.env.ct0 = "csrf";

    try {
      const client = fakeClient({ importCookies: vi.fn(async () => undefined) });
      const program = buildProgram(client);

      await program.parseAsync(["node", "xcli", "auth", "import-env"]);

      expect(client.importCookies).toHaveBeenCalledWith([
        "auth_token=auth; Domain=.twitter.com; Path=/; Secure; HttpOnly",
        "ct0=csrf; Domain=.twitter.com; Path=/; Secure",
      ]);
    } finally {
      restoreEnv("auth_token", originalAuthToken);
      restoreEnv("ct0", originalCt0);
    }
  });

  it("maps list add member to addListMember", async () => {
    const client = fakeClient({ addListMember: vi.fn(async () => ({ added: true })) });
    const program = buildProgram(client);

    await program.parseAsync(["node", "xcli", "list", "member", "add", "--list-id", "456", "--user-id", "123"]);

    expect(client.addListMember).toHaveBeenCalledWith({ listId: "456", userId: "123" });
  });

  it("exposes browser as an explicit backend option", () => {
    const program = buildProgram(fakeClient());

    const help = program.helpInformation();
    expect(help).toContain('"browser"');
    expect(help).toContain("--backend <backend>");
  });

  it("exposes browser-specific auth commands", () => {
    const program = buildProgram(fakeClient());
    const auth = program.commands.find((command) => command.name() === "auth");

    expect(auth?.helpInformation()).toContain("browser-login");
    expect(auth?.helpInformation()).toContain("browser-status");
    expect(auth?.helpInformation()).toContain("browser-clear");
    expect(auth?.helpInformation()).toContain("browser-import-cookies");
  });
});

function fakeClient(overrides: Partial<XClient> = {}): XClient {
  const unsupported = async () => {
    throw new UnsupportedOperationError("fake", "not implemented");
  };

  return {
    login: unsupported,
    importCookies: unsupported,
    status: unsupported,
    clearAuth: unsupported,
    createTweet: unsupported,
    getTweet: unsupported,
    searchTweets: unsupported,
    likeTweet: unsupported,
    retweet: unsupported,
    deleteTweet: unsupported,
    getProfile: unsupported,
    me: unsupported,
    userTweets: unsupported,
    likedTweets: unsupported,
    followers: unsupported,
    following: unsupported,
    follow: unsupported,
    trends: unsupported,
    listTweets: unsupported,
    sendDirectMessage: unsupported,
    createList: unsupported,
    deleteList: unsupported,
    addListMember: unsupported,
    removeListMember: unsupported,
    ...overrides,
  };
}

function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
}
