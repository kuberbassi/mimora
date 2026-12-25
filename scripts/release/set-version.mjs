#!/usr/bin/env node
// Stamps a release version into every version file of the project.
// Usage: node scripts/release/set-version.mjs <X.Y.Z>
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const version = (process.argv[2] || "").replace(/^v/, "");
if (!/^\d+\.\d+\.\d+$/.test(version)) {
  console.error("Usage: set-version.mjs <X.Y.Z>");
  process.exit(1);
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const write = (p, s) => writeFileSync(join(root, p), s);

function replaceOnce(path, text, regex, replacement) {
  if (!regex.test(text)) {
    console.error(`${path}: version pattern not found`);
    process.exit(1);
  }
  return text.replace(regex, replacement);
}

// package.json
{
  const p = "package.json";
  write(p, replaceOnce(p, read(p), /("version"\s*:\s*")[^"]+(")/, `$1${version}$2`));
}

// package-lock.json: root "version" and packages[""].version
{
  const p = "package-lock.json";
  let t = read(p);
  t = replaceOnce(p, t, /("version"\s*:\s*")[^"]+(")/, `$1${version}$2`);
  t = replaceOnce(p, t, /("packages"\s*:\s*\{\s*""\s*:\s*\{[^}]*?"version"\s*:\s*")[^"]+(")/, `$1${version}$2`);
  write(p, t);
}

// src-tauri/tauri.conf.json
{
  const p = "src-tauri/tauri.conf.json";
  write(p, replaceOnce(p, read(p), /("version"\s*:\s*")[^"]+(")/, `$1${version}$2`));
}

// src-tauri/Cargo.toml ([package] version)
{
  const p = "src-tauri/Cargo.toml";
  write(p, replaceOnce(p, read(p), /^(version\s*=\s*")[^"]+(")/m, `$1${version}$2`));
}

// src-tauri/Cargo.lock (the mimora package entry)
{
  const p = "src-tauri/Cargo.lock";
  write(p, replaceOnce(p, read(p), /(name = "mimora"\r?\nversion = ")[^"]+(")/, `$1${version}$2`));
}

console.log(`Stamped version ${version}`);
