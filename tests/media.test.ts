import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadMedia } from "../src/media.js";

describe("loadMedia", () => {
  it("loads supported media files with inferred mime types", () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "xcli-media-")), "image.png");
    fs.writeFileSync(file, "fake image");

    expect(loadMedia([file])).toEqual([
      {
        data: Buffer.from("fake image"),
        mediaType: "image/png",
      },
    ]);
  });

  it("rejects unsupported media extensions", () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "xcli-media-")), "note.txt");
    fs.writeFileSync(file, "not media");

    expect(() => loadMedia([file])).toThrow("Unsupported media file type");
  });
});
