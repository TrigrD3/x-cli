# x-cli-local

A local CLI for X automation, shaped around the actions people commonly use in n8n's X node.

This project supports three backends:
- **`browser` (Recommended - No X Developer Account Required)**: Uses Playwright browser automation in the background with your session cookies. Highly stable for fetching, replying, and deleting posts.
- **`cookie`**: Uses standard scraper calls via `agent-twitter-client`.
- **`api`**: Uses official X API credentials through `twitter-api-v2`.

---

## 📦 Global Installation

To install the CLI locally on your machine so you can run it directly as `xcli` from any folder in your terminal, run `npm link`:

1. Build the project:
   ```bash
   npm run build
   ```
2. Create the global symlink:
   ```bash
   npm link
   ```

Now you can run the CLI from anywhere using the `xcli` command!

---

## 🚀 Setup & Session Authentication

Since X aggressively blocks automated browser logins, authenticate your CLI by importing active cookies from your personal browser (Chrome/Safari) where you are already logged in:

1. Install a cookie exporter browser extension (e.g., **EditThisCookie** or **Get cookies.txt LOCALLY**).
2. Go to [x.com](https://x.com) and ensure you are logged in.
3. Export your cookies in **JSON** format.
4. Save the exported JSON as `cookies.json` in this project's root folder.
5. Import them into both CLI and Playwright profiles:
   ```bash
   xcli auth import-cookies ./cookies.json
   xcli auth browser-import-cookies ./cookies.json
   ```

---

## 💻 Browser Automation Commands (No-API Mode)

These commands run Playwright in the background using your imported session cookies:

### 1. Get Your Posts
Fetch your posts in clean JSON format:
```bash
xcli --backend browser user tweets --username "your_username" --limit 10
```

### 2. Post a Reply
Submit a reply to any tweet in the background:
```bash
xcli --backend browser tweet create --text "Your reply content" --reply-to "TWEET_ID"
```

### 3. Delete All Posts (Automated Loop Script)
Run the built-in background script to scroll, scan, and delete all your tweets automatically:
```bash
# Configure username in .env (e.g., TWITTER_USERNAME="your_username")
npm run build
node delete-all-no-api.js
```

---

## 🛠️ Official API & Scraper Backends

To use official developer API keys or alternative commands:

### Official API Auth
Define your X Developer credentials in `.env`:
```env
X_API_KEY="..."
X_API_SECRET="..."
X_ACCESS_TOKEN="..."
X_ACCESS_SECRET="..."
```

### Command Reference
```sh
# Tweet Actions
xcli tweet create --text "Hello from the CLI"
xcli tweet get --id 1234567890
xcli tweet search --query "n8n"
xcli tweet like --id 1234567890
xcli tweet retweet --id 1234567890
xcli tweet delete --id 1234567890

# User Profiles & Timelines
xcli user get --username TwitterDev
xcli user me
xcli user tweets --username TwitterDev --limit 10
xcli user followers --user-id 12345

# Lists & DMs
xcli list create --name "Research"
xcli list delete --id 123456
xcli list member add --list-id 123456 --user-id 2244994945
xcli dm send --user-id 2244994945 --text "Hello"
```

---

## ⚙️ Browser Configuration

- **Background (Headless) Mode**: By default, the browser runs silently in the background.
- **Show Browser Window**: To visually watch the browser automate actions (useful for debugging), run:
  ```bash
  export XCLI_BROWSER_HEADLESS="false"
  ```
