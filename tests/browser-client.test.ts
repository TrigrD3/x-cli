import { describe, expect, it } from "vitest";
import { browserCookiesFromExport, browserCookiesFromStoredCookies, buildIntentTweetUrl } from "../src/browser-client.js";

describe("browser backend helpers", () => {
  it("builds an X intent URL for text tweets and replies", () => {
    expect(buildIntentTweetUrl({ text: "hello world", replyTo: "123" })).toBe(
      "https://x.com/intent/tweet?text=hello+world&in_reply_to=123",
    );
  });

  it("duplicates twitter.com cookies onto x.com for browser sessions", () => {
    expect(browserCookiesFromStoredCookies([
      "auth_token=secret; Domain=.twitter.com; Path=/; Secure; HttpOnly",
    ])).toEqual([
      {
        name: "auth_token",
        value: "secret",
        domain: ".twitter.com",
        path: "/",
        expires: -1,
        secure: true,
        httpOnly: true,
        sameSite: "Lax",
      },
      {
        name: "auth_token",
        value: "secret",
        domain: ".x.com",
        path: "/",
        expires: -1,
        secure: true,
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
  });

  it("preserves exported browser cookie metadata and duplicates x.com cookies to twitter.com", () => {
    expect(browserCookiesFromExport([
      {
        name: "auth_token",
        value: "secret",
        domain: ".x.com",
        path: "/",
        expirationDate: 1814758996,
        httpOnly: true,
        secure: true,
        sameSite: "no_restriction",
      },
    ])).toEqual([
      {
        name: "auth_token",
        value: "secret",
        domain: ".x.com",
        path: "/",
        expires: 1814758996,
        httpOnly: true,
        secure: true,
        sameSite: "None",
      },
      {
        name: "auth_token",
        value: "secret",
        domain: ".twitter.com",
        path: "/",
        expires: 1814758996,
        httpOnly: true,
        secure: true,
        sameSite: "None",
      },
    ]);
  });
});
