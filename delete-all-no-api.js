import "dotenv/config";
import fs from "node:fs/promises";
import { BrowserXClient, importBrowserCookiesFile } from "./dist/browser-client.js";
import { createCookieStore } from "./dist/cookie-store.js";

async function main() {
  const store = createCookieStore();
  const browserClient = new BrowserXClient({ store });

  // First, check if the Playwright browser is already logged in
  console.log("Verifying Playwright browser session login status...");
  let browserStatus = await browserClient.status();
  
  if (!browserStatus.loggedIn) {
    console.log("Playwright browser is not logged in. Trying to sync from CLI cookie store...");
    try {
      await importBrowserCookiesFile(store.path);
      browserStatus = await browserClient.status();
    } catch (err) {
      console.warn("Could not auto-sync cookies directly from CLI store:", err.message);
    }
  }

  if (!browserStatus.loggedIn) {
    console.log("Playwright browser is still not logged in. Syncing workspace './cookies.json' directly...");
    try {
      await importBrowserCookiesFile("./cookies.json");
      browserStatus = await browserClient.status();
    } catch (err) {
      console.warn("Could not import './cookies.json' directly:", err.message);
    }
  }

  if (!browserStatus.loggedIn) {
    console.error("\n[Error] Playwright browser is not logged in. Please import fresh cookies.");
    console.log("Please run manually in your terminal:");
    console.log("  node dist/cli.js auth browser-import-cookies ./cookies.json");
    process.exit(1);
  }
  console.log("Browser session verified: Logged in successfully!");

  // Get username
  let username = process.env.TWITTER_USERNAME;
  if (!username) {
    console.error("\n[Error] TWITTER_USERNAME is not defined in your environment or .env file!");
    console.log("Please define it in your .env file: TWITTER_USERNAME=\"your_username\"");
    process.exit(1);
  }
  console.log(`Targeting user profile: @${username}`);

  let deletedCount = 0;
  while (true) {
    console.log(`\nFetching visible tweets for @${username} using first-class Browser timeline scraping...`);
    const tweets = await browserClient.userTweets(username, 40);
    console.log(`Found ${tweets.length} unique tweets on the profile timeline.`);

    if (tweets.length === 0) {
      console.log("No more tweets found on your profile page!");
      break;
    }

    console.log(`Deleting ${tweets.length} tweets in this batch via Playwright browser automation...`);
    for (const tweet of tweets) {
      console.log(`- Deleting tweet ID: ${tweet.id} ("${tweet.text.substring(0, 50).replace(/\r?\n/g, " ")}...")`);
      try {
        await browserClient.deleteTweet(tweet.id);
        deletedCount++;
        console.log(`  Success! (Total deleted: ${deletedCount})`);
      } catch (err) {
        console.error(`  Failed to delete tweet [${tweet.id}]:`, err.message || err);
      }
      
      // Respect X rates and simulate human browsing speed
      await new Promise((resolve) => setTimeout(resolve, 2500));
    }

    // Short wait before fetching the profile page again
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }

  console.log(`\nDeletion script completed! Deleted a total of ${deletedCount} tweets.`);
}

main().catch((error) => {
  console.error("An error occurred during execution:");
  console.error(error);
});
