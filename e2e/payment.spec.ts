import { test, expect, type Page } from "@playwright/test";
import { gzipSync } from "node:zlib";
async function capture(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: "screenshots/" + name + ".png",
    fullPage: true,
  });
  // The ticket cutouts deliberately extend 12px past each side of the paper.
  expect(
    await page
      .locator(".paper button,.paper input,.paper select,.paper .clock")
      .evaluateAll((nodes) =>
        nodes
          .filter((el) => {
            const p = el.closest(".paper")!.getBoundingClientRect(),
              b = el.getBoundingClientRect();
            return (
              b.width > 0 && (b.right > p.right + 1 || b.left < p.left - 1)
            );
          })
          .map((el) => el.outerHTML),
      ),
  ).toEqual([]);
}
test("buyer on desktop and phone", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("422"))
      errors.push(m.text());
  });
  await page.goto("/");
  const send = page.getByRole("button", { name: "Send ₦45,000" });
  await expect(send).toBeDisabled();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Piike Proof home" }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await page.mouse.click(5, 210);
  await capture(page, "desktop");
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await capture(page, "phone");
  await page.getByLabel("Amount in Naira").fill("45000.50");
  await expect(page.getByText("Send ₦45,000")).toBeVisible();
  await page.getByLabel("Amount in Naira").fill("5000000");
  await expect(page.getByText("Send ₦5,000,000")).toBeVisible();
  await page.getByRole("button", { name: "₦45,000", exact: true }).click();
  await page.getByLabel("Account number").fill("1234567890");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(send).toBeDisabled();
  await page.getByLabel("Account number").fill("0123456789");
  await expect(page.getByText("ADAOBI OKAFOR")).toBeVisible();
  await capture(page, "resolved");
  await send.click();
  await expect(page.getByRole("heading", { name: /PK-/ })).toBeVisible();
  await page.getByRole("button", { name: "Fail", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Transfer failed" }),
  ).toBeVisible();
  await page.getByLabel("View merchant receipt").click();
  await expect(page.getByText("Do not release goods.")).toBeVisible();
  await capture(page, "failed");
  expect(errors).toEqual([]);
});
test("merchant verification, offline and unknown receipts", async ({
  page,
  request,
  context,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/verify");
  await capture(page, "lookup");
  await page.getByLabel("Enter proof code").fill("PK-ZZZZ");
  await page.getByText("Check status").click();
  await expect(page.getByText("Receipt not found")).toBeVisible();
  await page.getByText("Check another code").click();
  await page.getByText("Offline JSON").click();
  const json = await (await request.get("/api/receipts/PK-8492")).text();
  await page.getByLabel("Signed receipt JSON").fill(json);
  await expect(page.getByText("Verify offline")).toBeEnabled();
  await context.setOffline(true);
  await page.getByText("Verify offline").click();
  await expect(page.getByText(/Valid signature/)).toBeVisible();
  await context.setOffline(false);
  await page.goto("/r/PK-8492");
  await expect(page.getByText("Settled in Naira")).toBeVisible();
  await capture(page, "merchant");
  const urls = await page.evaluate(() => [
    location.href,
    ...Array.from(
      document.querySelectorAll("script[src],link[rel=stylesheet]"),
      (e) => e.getAttribute("src") || e.getAttribute("href")!,
    ),
  ]);
  const sizes = await Promise.all(
    [...new Set(urls)].map(
      async (url) => gzipSync(await (await request.get(url)).body()).length,
    ),
  );
  console.log(
    "Merchant HTML, CSS & JS gzip bytes:",
    sizes.reduce((x, y) => x + y, 0),
  );
  await page.getByText("Inspect proof", { exact: false }).click();
  const input = page.getByLabel(/Tamper test/);
  await input.fill((await input.inputValue()).replace("4500000", "4500001"));
  await expect(
    page.getByText("Signature invalid. Receipt tampered."),
  ).toBeVisible();
  await capture(page, "tamper");
  await page.getByText("Reset", { exact: true }).click();
  await expect(
    page.getByText("Signature valid", { exact: true }),
  ).toBeVisible();
  expect(
    (await request.post("/api/webhooks/paystack", { data: {} })).status(),
  ).toBe(401);
});
test("live demo and reversal", async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 900 },
    recordVideo: {
      dir: "test-results/video",
      size: { width: 1440, height: 900 },
    },
  });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  try {
    await page.goto("/demo");
    const buyer = page.frameLocator("iframe[title=Buyer]"),
      merchant = page.frameLocator("iframe[title=Merchant]");
    await buyer.getByText("Use demo account").click();
    await buyer.getByRole("button", { name: "Send ₦45,000" }).click();
    const code = await buyer
      .getByRole("heading", { name: /PK-/ })
      .innerText({ timeout: 10000 });
    await merchant
      .getByLabel("Enter proof code")
      .pressSequentially(code.slice(3), { delay: 160 });
    await merchant.getByText("Check status").click();
    await expect(merchant.getByText("Naira in transit")).toBeVisible();
    await capture(page, "processing");
    const start = Date.now();
    await buyer.getByRole("button", { name: "Settle", exact: true }).click();
    await merchant.getByText("Settled in Naira").waitFor({ timeout: 5000 });
    console.log("Click to live verdict ms:", Date.now() - start);
    await capture(page, "demo");
    await buyer.getByText("Reverse", { exact: true }).click();
    await expect(
      merchant.getByRole("heading", { name: "Transfer reversed" }),
    ).toBeVisible();
    await expect(merchant.getByText("Do not release goods.")).toBeVisible();
    await capture(page, "reversed");
    await page.getByText("Live audit", { exact: false }).click();
    await expect(
      page.getByText(/v5 · REVERSED · Webhook HMAC verified · Ed25519 verified/),
    ).toBeVisible();
    await expect(
      page.getByText(/v1 · INITIATED · BUYER_INITIATE · Append-only log/),
    ).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await ctx.close();
    await page.video()?.saveAs("screenshots/demo.webm");
  }
});
