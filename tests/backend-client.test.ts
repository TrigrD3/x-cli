import { describe, expect, it, vi } from "vitest";
import { BackendClient } from "../src/backend-client.js";
import { UnsupportedOperationError } from "../src/errors.js";
import type { XClient } from "../src/x-client.js";

describe("BackendClient", () => {
  it("uses cookie backend first in auto mode for cookie-supported actions", async () => {
    const cookie = fakeClient({ getTweet: vi.fn(async () => ({ id: "1", backend: "cookie" })) });
    const api = fakeClient({ getTweet: vi.fn(async () => ({ id: "1", backend: "api" })) });

    const client = new BackendClient("auto", cookie, () => api);

    await expect(client.getTweet("1")).resolves.toEqual({ id: "1", backend: "cookie" });
    expect(cookie.getTweet).toHaveBeenCalledWith("1");
    expect(api.getTweet).not.toHaveBeenCalled();
  });

  it("falls back to API in auto mode when cookie backend marks an operation unsupported", async () => {
    const originalEnv = process.env.X_OAUTH2_ACCESS_TOKEN;
    process.env.X_OAUTH2_ACCESS_TOKEN = "token";

    try {
      const cookie = fakeClient({
        likedTweets: vi.fn(async () => {
          throw new UnsupportedOperationError("user liked", "not available");
        }),
      });
      const api = fakeClient({ likedTweets: vi.fn(async () => [{ id: "1" }]) });

      const client = new BackendClient("auto", cookie, () => api);

      await expect(client.likedTweets("TwitterDev", 1)).resolves.toEqual([{ id: "1" }]);
      expect(api.likedTweets).toHaveBeenCalledWith("TwitterDev", 1);
    } finally {
      if (originalEnv === undefined) {
        delete process.env.X_OAUTH2_ACCESS_TOKEN;
      } else {
        process.env.X_OAUTH2_ACCESS_TOKEN = originalEnv;
      }
    }
  });

  it("requires official API credentials for API-only actions in auto mode", async () => {
    const originalEnv = process.env.X_OAUTH2_ACCESS_TOKEN;
    delete process.env.X_OAUTH2_ACCESS_TOKEN;

    try {
      const client = new BackendClient("auto", fakeClient(), () => fakeClient());
      await expect(client.sendDirectMessage({ userId: "1", text: "hello" })).rejects.toThrow(
        "This action needs official API credentials",
      );
    } finally {
      if (originalEnv !== undefined) {
        process.env.X_OAUTH2_ACCESS_TOKEN = originalEnv;
      }
    }
  });

  it("routes explicitly selected browser backend operations to the browser client", async () => {
    const cookie = fakeClient();
    const browser = fakeClient({ createTweet: vi.fn(async () => ({ backend: "browser" })) });
    const client = new BackendClient("browser", cookie, () => fakeClient(), () => browser);

    await expect(client.createTweet({ text: "hello" })).resolves.toEqual({ backend: "browser" });
    expect(browser.createTweet).toHaveBeenCalledWith({ text: "hello" });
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
