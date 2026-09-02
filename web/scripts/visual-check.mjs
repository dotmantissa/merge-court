import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

import { chromium } from "@playwright/test";

const baseUrl = process.env.BASE_URL || "http://127.0.0.1:3000";
const artifacts = resolve(process.cwd(), "..", "artifacts");
await mkdir(artifacts, { recursive: true });

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function inspect(page, label) {
  const result = await page.evaluate(() => {
    const clipped = Array.from(document.querySelectorAll("button, a"))
      .filter((element) => {
        const style = window.getComputedStyle(element);
        return (
          style.display !== "none" &&
          element.clientWidth > 0 &&
          element.scrollWidth > element.clientWidth + 2
        );
      })
      .map((element) => element.textContent?.trim())
      .filter(Boolean);
    return {
      width: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      clipped,
    };
  });
  assert(
    result.scrollWidth <= result.width,
    `${label} has horizontal overflow: ${result.scrollWidth}px in ${result.width}px`,
  );
  assert(
    result.clipped.length === 0,
    `${label} has clipped controls: ${result.clipped.join(", ")}`,
  );
}

const browser = await chromium.launch({ headless: true });
const errors = [];

try {
  const desktop = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    colorScheme: "light",
  });
  const page = await desktop.newPage();
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "The docket" }).waitFor();
  await inspect(page, "desktop docket");
  await page.screenshot({
    path: resolve(artifacts, "docket-desktop-light.png"),
    fullPage: true,
  });

  await page.getByRole("button", { name: "Toggle color mode" }).click();
  await inspect(page, "desktop dark docket");
  await page.screenshot({
    path: resolve(artifacts, "docket-desktop-dark.png"),
    fullPage: true,
  });

  await page.goto(`${baseUrl}/file`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Bring a case" }).waitFor();
  await inspect(page, "desktop filing form");
  await page.screenshot({
    path: resolve(artifacts, "file-desktop-empty.png"),
    fullPage: true,
  });

  await page
    .getByLabel("Issue URL")
    .fill("https://github.com/genlayerlabs/genlayer-js/issues/210");
  await page
    .getByLabel("Pull request URL")
    .fill("https://github.com/genlayerlabs/genlayer-js/pull/211");
  await page.getByRole("button", { name: "Preview evidence" }).click();
  await page.getByText("Live GitHub evidence").waitFor({ timeout: 30_000 });
  await inspect(page, "desktop evidence preview");
  await page.screenshot({
    path: resolve(artifacts, "file-desktop-evidence.png"),
    fullPage: true,
  });

  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("heading", { name: "Sign in with GitHub" }).waitFor();
  await inspect(page, "GitHub sign in dialog");
  await page.screenshot({
    path: resolve(artifacts, "github-dialog.png"),
    fullPage: true,
  });
  await desktop.close();

  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    colorScheme: "light",
  });
  const mobilePage = await mobile.newPage();
  mobilePage.on("pageerror", (error) => errors.push(error.message));
  await mobilePage.goto(baseUrl, { waitUntil: "networkidle" });
  await mobilePage.getByRole("heading", { name: "The docket" }).waitFor();
  await inspect(mobilePage, "mobile docket");
  await mobilePage.screenshot({
    path: resolve(artifacts, "docket-mobile.png"),
    fullPage: true,
  });

  await mobilePage.goto(`${baseUrl}/file`, { waitUntil: "networkidle" });
  await mobilePage.getByRole("heading", { name: "Bring a case" }).waitFor();
  await inspect(mobilePage, "mobile filing form");
  await mobilePage.screenshot({
    path: resolve(artifacts, "file-mobile.png"),
    fullPage: true,
  });
  await mobile.close();

  assert(errors.length === 0, `Browser errors: ${errors.join(" | ")}`);
  console.log("Visual checks passed for desktop, mobile, both themes, live evidence, and GitHub sign in.");
} finally {
  await browser.close();
}
