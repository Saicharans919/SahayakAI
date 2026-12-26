import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

test("blank-question writing help leaves the exact saved question model and cancellation parity test unchanged", () => {
  const pinned = "82c26e9220a1da9a4327bf6c2a8ba16369ac4f7a";
  const repo = realpathSync(fileURLToPath(new URL("../../../..", import.meta.url)));
  const git = path.join(repo, ".git");
  const objects = path.join(git, "objects");
  const blankConfig = path.join(git, "copy-review-no-global-config");
  assert.equal(realpathSync(git), git);
  assert.equal(realpathSync(objects), objects);
  assert.ok(!existsSync(path.join(git, "commondir")) && !existsSync(path.join(objects, "info", "alternates")) && !existsSync(blankConfig));
  const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: blankConfig, GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0" };
  for (const file of ["business-question-model.ts", "business-question-acquisition.test.mjs"]) {
    const locked = execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob",
      pinned + ":frontend/src/features/founder_canvas/" + file], { cwd: repo, env, encoding: "utf8", maxBuffer: 60_000 });
    const live = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.equal(live.replace(/\r\n/g, "\n"), locked.replace(/\r\n/g, "\n"), file);
  }
});
