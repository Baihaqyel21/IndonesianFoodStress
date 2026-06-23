import fs from "node:fs/promises";
import { chromium } from "playwright";

const browser = await chromium.launch({
  headless: true,
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
});
const results = { consoleErrors: [], pageErrors: [], checks: {}, tabs: {} };
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  acceptDownloads: true,
});
page.on("console", (message) => {
  if (message.type() === "error") results.consoleErrors.push(message.text());
});
page.on("pageerror", (error) => results.pageErrors.push(error.message));
page.on("response", (response) => {
  if (response.status() >= 400) {
    results.consoleErrors.push(`${response.status()} ${response.url()}`);
  }
});

await page.goto("http://localhost:4173/", { waitUntil: "networkidle", timeout: 120000 });
await page.waitForSelector(".landing-page");
results.checks.title = await page.locator(".landing-copy h1").innerText();
results.checks.heroImageLoaded = await page.locator(".landing-photo").evaluate(
  (image) => image.complete && image.naturalWidth > 0,
);

const overflowCheck = () => page.evaluate(() => ({
  documentWidth: document.documentElement.scrollWidth,
  viewportWidth: window.innerWidth,
  overlappingButtons: [...document.querySelectorAll("button, a")].some((element, index, items) => {
    const box = element.getBoundingClientRect();
    if (!box.width || !box.height) return false;
    return items.slice(index + 1).some((other) => {
      const otherBox = other.getBoundingClientRect();
      if (!otherBox.width || !otherBox.height) return false;
      const overlapWidth = Math.min(box.right, otherBox.right) - Math.max(box.left, otherBox.left);
      const overlapHeight = Math.min(box.bottom, otherBox.bottom) - Math.max(box.top, otherBox.top);
      return overlapWidth > 8 && overlapHeight > 8;
    });
  }),
}));

results.checks.desktop = await overflowCheck();
const tabs = ["Peta", "Indeks", "Sinyal", "Harga", "Forecast", "Metodologi"];
await page.mouse.move(720, 4);
await page.waitForTimeout(350);
for (const label of tabs) {
  await page.getByRole("button", { name: label, exact: true }).click();
  await page.waitForTimeout(700);
  results.tabs[label] = {
    visible: await page.locator(".tab-page").isVisible(),
    canvases: await page.locator(".tab-page canvas").count(),
    overflow: await overflowCheck(),
  };
}

await page.getByRole("button", { name: "Peta", exact: true }).click();
await page.getByRole("button", { name: /#1 Papua Pegunungan/ }).click();
await page.waitForSelector(".province-panel");
results.checks.provincePanel = await page.locator(".province-panel h3").innerText();
await page.locator(".province-backdrop").click({ position: { x: 5, y: 5 } });
await page.waitForSelector(".province-panel", { state: "detached" });

await page.getByRole("button", { name: "Sinyal", exact: true }).click();
for (const panel of ["Validasi dan SKPG", "Rantai pasok", "Profil pangan"]) {
  await page.getByRole("tab", { name: panel }).click();
  await page.waitForTimeout(500);
  results.checks[`signal_${panel}`] = await page.locator(".signals-panel").isVisible();
}

await page.getByRole("button", { name: "Harga", exact: true }).click();
const commoditySelect = page.locator(".tab-page select").first();
const before = await commoditySelect.inputValue();
await commoditySelect.selectOption({ index: 1 });
results.checks.commodityChanged = before !== (await commoditySelect.inputValue());

await page.getByRole("button", { name: /INDONESIAN FOOD STRESS/ }).click();
await page.mouse.move(720, 4);
await page.waitForTimeout(350);
const downloadPromise = page.waitForEvent("download");
await page.getByRole("button", { name: "Export overview" }).click();
const download = await downloadPromise;
const downloadPath = await download.path();
results.checks.export = {
  suggestedFilename: download.suggestedFilename(),
  bytes: (await fs.stat(downloadPath)).size,
};
await page.waitForSelector(".export-toast.success");

const mobile = await browser.newPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  isMobile: true,
});
mobile.on("console", (message) => {
  if (message.type() === "error") results.consoleErrors.push(`mobile: ${message.text()}`);
});
mobile.on("pageerror", (error) => results.pageErrors.push(`mobile: ${error.message}`));
await mobile.goto("http://localhost:4173/", { waitUntil: "networkidle", timeout: 120000 });
results.checks.mobileLanding = await mobile.evaluate(() => ({
  width: document.documentElement.scrollWidth,
  viewportWidth: window.innerWidth,
  imageLoaded: document.querySelector(".landing-photo")?.complete,
}));
await mobile.getByRole("button", { name: "Buka navigasi" }).click();
await mobile.getByRole("button", { name: "Sinyal", exact: true }).click();
results.checks.mobileSignals = await mobile.evaluate(() => ({
  width: document.documentElement.scrollWidth,
  viewportWidth: window.innerWidth,
  tabsVisible: document.querySelector(".signals-tabs")?.getBoundingClientRect().width > 0,
}));

await fs.writeFile(
  "logs/qa-results.json",
  JSON.stringify(results, null, 2),
  "utf8",
);
console.log(JSON.stringify(results, null, 2));
await browser.close();
