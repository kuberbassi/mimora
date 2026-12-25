#!/usr/bin/env node
// Prints the next release version (no "v" prefix) from the highest existing vX.Y.Z git tag.
// Usage: node scripts/release/next-version.mjs [patch|minor|major]
import { execFileSync } from "node:child_process";

const bump = (process.argv[2] || "patch").toLowerCase();
if (!["patch", "minor", "major"].includes(bump)) {
  console.error(`Unknown bump "${bump}" (expected patch|minor|major)`);
  process.exit(1);
}

const tags = execFileSync("git", ["tag", "--list", "v*"], { encoding: "utf8" })
  .split(/\r?\n/)
  .map((t) => /^v(\d+)\.(\d+)\.(\d+)$/.exec(t.trim()))
  .filter(Boolean)
  .map((m) => [Number(m[1]), Number(m[2]), Number(m[3])]);

tags.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
let [major, minor, patch] = tags.length ? tags[tags.length - 1] : [1, 0, -1];

if (bump === "major") {
  major += 1;
  minor = 0;
  patch = 0;
} else if (bump === "minor") {
  minor += 1;
  patch = 0;
} else {
  patch += 1;
}

console.log(`${major}.${minor}.${patch}`);
