import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const baseUrl = process.env.PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
if (!baseUrl) {
  throw new Error("PUBLIC_APP_URL is required");
}
const parsed = new URL(baseUrl);
if (!["http:", "https:"].includes(parsed.protocol)) {
  throw new Error("PUBLIC_APP_URL must use HTTP or HTTPS");
}

const manifest = JSON.parse(
  await readFile(resolve(root, "deploy", "github-app-manifest.json"), "utf8"),
);
manifest.name = process.env.GITHUB_APP_NAME?.trim() || manifest.name;
manifest.url = baseUrl;
manifest.hook_attributes.url = `${baseUrl}/api/github/webhook`;
manifest.redirect_url = `${baseUrl}/reviews`;
manifest.setup_url = `${baseUrl}/reviews`;

process.stdout.write(`${JSON.stringify(manifest, null, 2)}\n`);
