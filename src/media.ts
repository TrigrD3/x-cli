import fs from "node:fs";
import path from "node:path";
import { lookup } from "mime-types";
import { CliError } from "./errors.js";

export interface MediaUpload {
  data: Buffer;
  mediaType: string;
}

export function loadMedia(files: string[] = []): MediaUpload[] {
  return files.map((file) => {
    const mediaType = lookup(file);

    if (!mediaType) {
      throw new CliError(`Could not infer media type for ${file}`);
    }

    const ext = path.extname(file).toLowerCase();
    if (![".jpg", ".jpeg", ".png", ".gif", ".mp4"].includes(ext)) {
      throw new CliError(`Unsupported media file type ${ext || "(none)"} for ${file}`);
    }

    return {
      data: fs.readFileSync(file),
      mediaType,
    };
  });
}
