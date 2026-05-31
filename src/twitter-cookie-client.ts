import { Scraper, SearchMode } from "agent-twitter-client";
import { UnsupportedOperationError } from "./errors.js";
import { collectAsync } from "./output.js";
import type { CookieStore, CookieInput } from "./cookie-store.js";
import type { MediaUpload } from "./media.js";
import type { XClient } from "./x-client.js";

export type SearchModeOption = "latest" | "top";

export interface CookieClientOptions {
  store: CookieStore;
}

export class TwitterCookieClient implements XClient {
  private readonly scraper: Scraper;
  private readonly store: CookieStore;

  constructor(options: CookieClientOptions, scraper = new Scraper()) {
    this.store = options.store;
    this.scraper = scraper;
  }

  async login(input?: { username: string; password: string; email?: string }): Promise<void> {
    if (!input) {
      throw new UnsupportedOperationError("auth login", "cookie backend needs username and password");
    }

    await this.scraper.login(input.username, input.password, input.email);
    await this.store.write((await this.scraper.getCookies()).map((cookie) => cookie.toString()));
  }

  async importCookies(cookies: CookieInput[]): Promise<void> {
    await this.store.write(cookies);
  }

  async status(): Promise<{ cookiePath: string; hasCookies: boolean; loggedIn: boolean | null }> {
    const hasCookies = await this.store.exists();

    if (!hasCookies) {
      return { cookiePath: this.store.path, hasCookies, loggedIn: null };
    }

    await this.loadCookies();
    return {
      cookiePath: this.store.path,
      hasCookies,
      loggedIn: await this.scraper.isLoggedIn(),
    };
  }

  async clearAuth(): Promise<void> {
    await this.scraper.clearCookies();
    await this.store.clear();
  }

  async createTweet(input: {
    text: string;
    replyTo?: string;
    quoteTweetId?: string;
    media?: MediaUpload[];
  }): Promise<unknown> {
    await this.loadCookies();

    if (input.quoteTweetId) {
      return this.scraper.sendQuoteTweet(
        input.text,
        input.quoteTweetId,
        input.media ? { mediaData: input.media } : undefined,
      );
    }

    return this.scraper.sendTweet(input.text, input.replyTo, input.media);
  }

  async getTweet(id: string): Promise<unknown> {
    await this.loadCookies();
    return this.scraper.getTweet(id);
  }

  async searchTweets(input: { query: string; limit: number; mode: SearchModeOption }): Promise<unknown[]> {
    await this.loadCookies();
    return collectAsync(this.scraper.searchTweets(input.query, input.limit, toSearchMode(input.mode)), input.limit);
  }

  async likeTweet(id: string): Promise<unknown> {
    await this.loadCookies();
    return this.scraper.likeTweet(id);
  }

  async retweet(id: string): Promise<unknown> {
    await this.loadCookies();
    return this.scraper.retweet(id);
  }

  async deleteTweet(): Promise<never> {
    throw new UnsupportedOperationError("tweet delete", "agent-twitter-client does not expose a verified delete method");
  }

  async getProfile(username: string): Promise<unknown> {
    await this.loadCookies();
    return this.scraper.getProfile(username);
  }

  async me(): Promise<unknown> {
    await this.loadCookies();
    return this.scraper.me();
  }

  async userTweets(username: string, limit: number): Promise<unknown[]> {
    await this.loadCookies();
    return collectAsync(this.scraper.getTweets(username, limit), limit);
  }

  async likedTweets(username: string, limit: number): Promise<unknown[]> {
    void username;
    void limit;
    throw new UnsupportedOperationError("user liked", "agent-twitter-client does not expose a typed liked-tweets method");
  }

  async followers(userId: string, limit: number): Promise<unknown[]> {
    await this.loadCookies();
    return collectAsync(this.scraper.getFollowers(userId, limit), limit);
  }

  async following(userId: string, limit: number): Promise<unknown[]> {
    await this.loadCookies();
    return collectAsync(this.scraper.getFollowing(userId, limit), limit);
  }

  async follow(username: string): Promise<unknown> {
    await this.loadCookies();
    return this.scraper.followUser(username);
  }

  async trends(): Promise<unknown> {
    await this.loadCookies();
    return this.scraper.getTrends();
  }

  async listTweets(id: string, limit: number): Promise<unknown> {
    await this.loadCookies();
    return this.scraper.fetchListTweets(id, limit);
  }

  async sendDirectMessage(): Promise<never> {
    throw new UnsupportedOperationError("dm send", "agent-twitter-client does not expose a verified direct-message method");
  }

  async createList(): Promise<never> {
    throw new UnsupportedOperationError("list create", "agent-twitter-client does not expose verified list mutation methods");
  }

  async deleteList(): Promise<never> {
    throw new UnsupportedOperationError("list delete", "agent-twitter-client does not expose verified list mutation methods");
  }

  async addListMember(): Promise<never> {
    throw new UnsupportedOperationError("list member add", "agent-twitter-client does not expose verified list mutation methods");
  }

  async removeListMember(): Promise<never> {
    throw new UnsupportedOperationError("list member remove", "agent-twitter-client does not expose verified list mutation methods");
  }

  private async loadCookies(): Promise<void> {
    await this.scraper.setCookies(await this.store.read());
  }
}

function toSearchMode(mode: SearchModeOption): SearchMode {
  return mode === "top" ? SearchMode.Top : SearchMode.Latest;
}
