import { CliError, UnsupportedOperationError } from "./errors.js";
import { TwitterCookieClient } from "./twitter-cookie-client.js";
import { hasApiCredentials, TwitterOfficialApiClient } from "./twitter-api-client.js";
import type { XClient } from "./x-client.js";

export type BackendMode = "auto" | "cookie" | "api" | "browser";

export class BackendClient implements XClient {
  constructor(
    private readonly mode: BackendMode,
    private readonly cookie: XClient,
    private readonly apiFactory: () => XClient = () => new TwitterOfficialApiClient(),
    private readonly browserFactory?: () => XClient,
  ) {}

  login(input: Parameters<XClient["login"]>[0]) {
    if (this.mode === "browser") {
      return this.browser().login(input);
    }

    return this.cookie.login(input);
  }

  importCookies(input: Parameters<XClient["importCookies"]>[0]) {
    if (this.mode === "browser") {
      return this.browser().importCookies(input);
    }

    return this.cookie.importCookies(input);
  }

  clearAuth() {
    if (this.mode === "browser") {
      return this.browser().clearAuth();
    }

    return this.cookie.clearAuth();
  }

  async status(): Promise<unknown> {
    if (this.mode === "browser") {
      return this.browser().status();
    }

    if (this.mode === "api") {
      return this.api().status();
    }

    const cookieStatus = await this.cookie.status();
    return {
      backend: this.mode,
      cookie: cookieStatus,
      apiAvailable: hasApiCredentials(),
    };
  }

  createTweet(input: Parameters<XClient["createTweet"]>[0]) {
    return this.preferCookie((client) => client.createTweet(input));
  }

  getTweet(id: string) {
    return this.preferCookie((client) => client.getTweet(id));
  }

  searchTweets(input: Parameters<XClient["searchTweets"]>[0]) {
    return this.preferCookie((client) => client.searchTweets(input));
  }

  likeTweet(id: string) {
    return this.preferCookie((client) => client.likeTweet(id));
  }

  retweet(id: string) {
    return this.preferCookie((client) => client.retweet(id));
  }

  deleteTweet(id: string) {
    return this.preferApi((client) => client.deleteTweet(id));
  }

  getProfile(username: string) {
    return this.preferCookie((client) => client.getProfile(username));
  }

  me() {
    return this.preferCookie((client) => client.me());
  }

  userTweets(username: string, limit: number) {
    return this.preferCookie((client) => client.userTweets(username, limit));
  }

  likedTweets(username: string, limit: number) {
    return this.preferApi((client) => client.likedTweets(username, limit));
  }

  followers(userId: string, limit: number) {
    return this.preferCookie((client) => client.followers(userId, limit));
  }

  following(userId: string, limit: number) {
    return this.preferCookie((client) => client.following(userId, limit));
  }

  follow(username: string) {
    return this.preferCookie((client) => client.follow(username));
  }

  trends() {
    return this.preferCookie((client) => client.trends());
  }

  listTweets(id: string, limit: number) {
    return this.preferCookie((client) => client.listTweets(id, limit));
  }

  sendDirectMessage(input: Parameters<XClient["sendDirectMessage"]>[0]) {
    return this.preferApi((client) => client.sendDirectMessage(input));
  }

  createList(input: Parameters<XClient["createList"]>[0]) {
    return this.preferApi((client) => client.createList(input));
  }

  deleteList(id: string) {
    return this.preferApi((client) => client.deleteList(id));
  }

  addListMember(input: Parameters<XClient["addListMember"]>[0]) {
    return this.preferApi((client) => client.addListMember(input));
  }

  removeListMember(input: Parameters<XClient["removeListMember"]>[0]) {
    return this.preferApi((client) => client.removeListMember(input));
  }

  private async preferCookie<T>(operation: (client: XClient) => Promise<T>): Promise<T> {
    if (this.mode === "browser") {
      return operation(this.browser());
    }

    if (this.mode === "api") {
      return operation(this.api());
    }

    if (this.mode === "cookie") {
      return operation(this.cookie);
    }

    try {
      return await operation(this.cookie);
    } catch (error) {
      if (error instanceof UnsupportedOperationError && hasApiCredentials()) {
        return operation(this.api());
      }

      throw error;
    }
  }

  private async preferApi<T>(operation: (client: XClient) => Promise<T>): Promise<T> {
    if (this.mode === "browser") {
      return operation(this.browser());
    }

    if (this.mode === "cookie") {
      return operation(this.cookie);
    }

    if (hasApiCredentials()) {
      return operation(this.api());
    }

    if (this.mode === "api") {
      return operation(this.api());
    }

    throw new CliError("This action needs official API credentials. Set X_OAUTH2_ACCESS_TOKEN, or use OAuth1 X_API_KEY/X_API_SECRET/X_ACCESS_TOKEN/X_ACCESS_SECRET.");
  }

  private api(): XClient {
    return this.apiFactory();
  }

  private browser(): XClient {
    if (!this.browserFactory) {
      throw new CliError("Browser backend is not configured.");
    }

    return this.browserFactory();
  }
}
