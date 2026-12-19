import { test, expect } from "@playwright/test";
test.use({ viewport: { width: 375, height: 812 } });

test("read a buyer QR with a simulated camera, then reconnect", async ({
  page,
  context,
}) => {
  await page.goto("/pay/PK-8492");
  const qr = await page
    .getByLabel("View merchant receipt")
    .locator("svg")
    .screenshot({ animations: "disabled" });
  await page.addInitScript((image) => {
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 480;
        const ctx = canvas.getContext("2d")!;
        const img = new Image();
        img.src = "data:image/png;base64," + image;
        await img.decode();
        setInterval(() => ctx.drawImage(img, 0, 0, 480, 480), 100);
        return canvas.captureStream(10);
      },
    });
  }, qr.toString("base64"));
  await page.goto("/verify");
  await page.getByRole("button", { name: "Scan QR" }).click();
  await expect(page).toHaveURL(/\/r\/PK-8492$/);
  const settled = page.getByRole("heading", { name: "Settled in Naira" });
  await expect(settled).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText("Do not release goods.")).toBeVisible();
  await expect(settled).not.toBeVisible();
  await context.setOffline(false);
  await expect(settled).toBeVisible({ timeout: 18000 });
});

test("measure a cold merchant load at 1.6 Mbps with 150 ms latency", async ({
  page,
  context,
}) => {
  const session = await context.newCDPSession(page);
  await session.send("Network.enable");
  await session.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 150,
    downloadThroughput: 200000,
    uploadThroughput: 93750,
    connectionType: "cellular4g",
  });
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (document.querySelector(".verdict.SETTLED")) {
        performance.mark("verified-verdict");
        observer.disconnect();
      }
    }).observe(document, { subtree: true, childList: true, attributes: true });
  });
  await page.goto("/r/PK-8492", { waitUntil: "commit" });
  await expect(
    page.getByRole("heading", { name: "Settled in Naira" }),
  ).toBeVisible();
  console.log(
    "Time to signed verdict (ms)",
    await page.evaluate(
      () => performance.getEntriesByName("verified-verdict")[0].startTime,
    ),
  );
});

test("camera permission fallback and keyboard lookup", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        throw Error("Permission denied");
      },
    });
  });
  await page.goto("/verify");
  await page.getByRole("button", { name: "Scan QR" }).click();
  await expect(page.getByText(/Camera unavailable/)).toBeVisible();
  await page.getByText("Close scanner").click();
  const input = page.getByLabel("Enter proof code");
  await input.fill("000F");
  await input.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Transfer failed" }),
  ).toBeVisible();
});
