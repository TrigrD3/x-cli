import type { CookieInput } from "./cookie-store.js";
import type { MediaUpload } from "./media.js";
import type { SearchModeOption } from "./twitter-cookie-client.js";

export interface CreateTweetInput {
  text: string;
  replyTo?: string;
  quoteTweetId?: string;
  media?: MediaUpload[];
}

export interface XClient {
  login(input?: { username: string; password: string; email?: string }): Promise<void>;
  importCookies(cookies: CookieInput[]): Promise<void>;
  status(): Promise<unknown>;
  clearAuth(): Promise<void>;
  createTweet(input: CreateTweetInput): Promise<unknown>;
  getTweet(id: string): Promise<unknown>;
  searchTweets(input: { query: string; limit: number; mode: SearchModeOption }): Promise<unknown[]>;
  likeTweet(id: string): Promise<unknown>;
  retweet(id: string): Promise<unknown>;
  deleteTweet(id: string): Promise<unknown>;
  getProfile(username: string): Promise<unknown>;
  me(): Promise<unknown>;
  userTweets(username: string, limit: number): Promise<unknown[]>;
  likedTweets(username: string, limit: number): Promise<unknown[]>;
  followers(userId: string, limit: number): Promise<unknown[]>;
  following(userId: string, limit: number): Promise<unknown[]>;
  follow(username: string): Promise<unknown>;
  trends(): Promise<unknown>;
  listTweets(id: string, limit: number): Promise<unknown>;
  sendDirectMessage(input: { userId: string; text: string }): Promise<unknown>;
  createList(input: { name: string; description?: string; private?: boolean }): Promise<unknown>;
  deleteList(id: string): Promise<unknown>;
  addListMember(input: { listId: string; userId: string }): Promise<unknown>;
  removeListMember(input: { listId: string; userId: string }): Promise<unknown>;
}
