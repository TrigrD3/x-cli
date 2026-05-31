import { TwitterApi } from "twitter-api-v2";
import type { SendTweetV2Params, TwitterApiReadWrite } from "twitter-api-v2";
import { CliError, UnsupportedOperationError } from "./errors.js";
import { collectAsync } from "./output.js";
import type { CreateTweetInput, XClient } from "./x-client.js";

interface OAuth1Credentials {
  appKey: string;
  appSecret: string;
  accessToken: string;
  accessSecret: string;
}

type ApiCredentials =
  | { type: "oauth2"; accessToken: string }
  | { type: "oauth1"; credentials: OAuth1Credentials };

export class TwitterOfficialApiClient implements XClient {
  private readonly client: TwitterApiReadWrite;
  private loggedUserId?: string;

  constructor(credentials = readApiCredentials()) {
    if (credentials.type === "oauth2") {
      this.client = new TwitterApi(credentials.accessToken).readWrite;
    } else {
      this.client = new TwitterApi(credentials.credentials).readWrite;
    }
  }

  async login(): Promise<never> {
    throw new UnsupportedOperationError("auth login", "official API mode uses existing OAuth credentials from environment variables");
  }

  async importCookies(): Promise<never> {
    throw new UnsupportedOperationError("auth import-cookies", "official API mode does not use browser cookies");
  }

  async status(): Promise<unknown> {
    const me = await this.client.v2.me();
    return { backend: "api", authenticated: true, user: me.data };
  }

  async clearAuth(): Promise<never> {
    throw new UnsupportedOperationError("auth clear", "official API credentials are read from environment variables");
  }

  async createTweet(input: CreateTweetInput): Promise<unknown> {
    const payload = await this.tweetPayload(input);

    if (input.replyTo) {
      return this.client.v2.reply(input.text, input.replyTo, payload);
    }

    if (input.quoteTweetId) {
      return this.client.v2.quote(input.text, input.quoteTweetId, payload);
    }

    return this.client.v2.tweet(input.text, payload);
  }

  async getTweet(id: string): Promise<unknown> {
    return this.client.v2.singleTweet(id, defaultTweetFields());
  }

  async searchTweets(input: { query: string; limit: number }): Promise<unknown[]> {
    return collectAsync(await this.client.v2.search(input.query, { max_results: pageSize(input.limit), ...defaultTweetFields() }), input.limit);
  }

  async likeTweet(id: string): Promise<unknown> {
    return this.client.v2.like(await this.userId(), id);
  }

  async retweet(id: string): Promise<unknown> {
    return this.client.v2.retweet(await this.userId(), id);
  }

  async deleteTweet(id: string): Promise<unknown> {
    return this.client.v2.deleteTweet(id);
  }

  async getProfile(username: string): Promise<unknown> {
    return this.client.v2.userByUsername(username, defaultUserFields());
  }

  async me(): Promise<unknown> {
    return this.client.v2.me(defaultUserFields());
  }

  async userTweets(username: string, limit: number): Promise<unknown[]> {
    const user = await this.client.v2.userByUsername(username);
    return collectAsync(await this.client.v2.userTimeline(user.data.id, { max_results: pageSize(limit), ...defaultTweetFields() }), limit);
  }

  async likedTweets(username: string, limit: number): Promise<unknown[]> {
    const user = await this.client.v2.userByUsername(username);
    return collectAsync(await this.client.v2.userLikedTweets(user.data.id, { max_results: pageSize(limit), ...defaultTweetFields() }), limit);
  }

  async followers(userId: string, limit: number): Promise<unknown[]> {
    return collectAsync(await this.client.v2.followers(userId, { max_results: pageSize(limit), asPaginator: true, ...defaultUserFields() }), limit);
  }

  async following(userId: string, limit: number): Promise<unknown[]> {
    return collectAsync(await this.client.v2.following(userId, { max_results: pageSize(limit), asPaginator: true, ...defaultUserFields() }), limit);
  }

  async follow(username: string): Promise<unknown> {
    const target = await this.client.v2.userByUsername(username);
    return this.client.v2.follow(await this.userId(), target.data.id);
  }

  async trends(): Promise<never> {
    throw new UnsupportedOperationError("trends", "X API v2 does not expose the legacy trends endpoint used by web/cookie mode");
  }

  async listTweets(id: string, limit: number): Promise<unknown[]> {
    return collectAsync(await this.client.v2.listTweets(id, { max_results: pageSize(limit), ...defaultTweetFields() }), limit);
  }

  async sendDirectMessage(input: { userId: string; text: string }): Promise<unknown> {
    return this.client.v2.sendDmToParticipant(input.userId, { text: input.text });
  }

  async createList(input: { name: string; description?: string; private?: boolean }): Promise<unknown> {
    return this.client.v2.createList({
      name: input.name,
      description: input.description,
      private: input.private,
    });
  }

  async deleteList(id: string): Promise<unknown> {
    return this.client.v2.removeList(id);
  }

  async addListMember(input: { listId: string; userId: string }): Promise<unknown> {
    return this.client.v2.addListMember(input.listId, input.userId);
  }

  async removeListMember(input: { listId: string; userId: string }): Promise<unknown> {
    return this.client.v2.removeListMember(input.listId, input.userId);
  }

  private async tweetPayload(input: CreateTweetInput) {
    const mediaIds = [];

    for (const media of input.media ?? []) {
      mediaIds.push(await this.client.v2.uploadMedia(media.data, { media_type: media.mediaType as never }));
    }

    if (mediaIds.length === 0) {
      return undefined;
    }

    if (mediaIds.length > 4) {
      throw new CliError("X supports at most 4 media attachments per tweet.");
    }

    return { media: { media_ids: mediaIds as NonNullable<NonNullable<SendTweetV2Params["media"]>["media_ids"]> } };
  }

  private async userId(): Promise<string> {
    if (!this.loggedUserId) {
      this.loggedUserId = (await this.client.v2.me()).data.id;
    }

    return this.loggedUserId;
  }
}

export function hasApiCredentials(env = process.env): boolean {
  return Boolean(env.X_OAUTH2_ACCESS_TOKEN ?? env.TWITTER_OAUTH2_ACCESS_TOKEN) || Boolean(
    env.X_API_KEY &&
    env.X_API_SECRET &&
    env.X_ACCESS_TOKEN &&
    env.X_ACCESS_SECRET,
  ) || Boolean(
    env.TWITTER_API_KEY &&
    env.TWITTER_API_SECRET_KEY &&
    env.TWITTER_ACCESS_TOKEN &&
    env.TWITTER_ACCESS_TOKEN_SECRET,
  );
}

function readApiCredentials(env = process.env): ApiCredentials {
  const oauth2AccessToken = env.X_OAUTH2_ACCESS_TOKEN ?? env.TWITTER_OAUTH2_ACCESS_TOKEN;
  if (oauth2AccessToken) {
    return { type: "oauth2", accessToken: oauth2AccessToken };
  }

  const appKey = env.X_API_KEY ?? env.TWITTER_API_KEY;
  const appSecret = env.X_API_SECRET ?? env.TWITTER_API_SECRET_KEY;
  const accessToken = env.X_ACCESS_TOKEN ?? env.TWITTER_ACCESS_TOKEN;
  const accessSecret = env.X_ACCESS_SECRET ?? env.TWITTER_ACCESS_TOKEN_SECRET;

  if (appKey && appSecret && accessToken && accessSecret) {
    return {
      type: "oauth1",
      credentials: { appKey, appSecret, accessToken, accessSecret },
    };
  }

  throw new CliError("Missing official API credentials. Set X_OAUTH2_ACCESS_TOKEN or OAuth1 X_API_KEY/X_API_SECRET/X_ACCESS_TOKEN/X_ACCESS_SECRET.");
}

function pageSize(limit: number): number {
  return Math.max(10, Math.min(limit, 100));
}

function defaultTweetFields() {
  return {
    "tweet.fields": "author_id,created_at,conversation_id,public_metrics,referenced_tweets",
    expansions: "author_id,attachments.media_keys",
    "media.fields": "url,preview_image_url,type",
    "user.fields": "id,name,username,verified",
  };
}

function defaultUserFields() {
  return {
    "user.fields": "id,name,username,description,verified,public_metrics,profile_image_url",
  };
}
