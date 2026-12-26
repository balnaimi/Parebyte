import { expect, test } from "@playwright/test";
import { fixtureFiles, launchApp, openMediaViaDialog } from "./helpers";

test("zooms deeply into a recording longer than ten minutes", async () => {
  const handle = await launchApp();
  try {
    const { page } = handle;
    await openMediaViaDialog(page, handle, fixtureFiles.longVideo);
    await expect(page.getByTestId("timeline")).toBeVisible();

    const zoomIn = page.getByTestId("zoom-in");
    let clicks = 0;
    while (!(await zoomIn.isDisabled()) && clicks < 80) {
      await zoomIn.click();
      clicks += 1;
    }
    await expect(zoomIn).toBeDisabled();

    const visibleDuration = await page.evaluate(() => {
      const content = document.querySelector<HTMLElement>(".timeline-content");
      const scroll = document.querySelector<HTMLElement>(".timeline-scroll");
      const ruler = document.querySelector<HTMLElement>('[data-testid="timeline-ruler"]');
      if (!content || !scroll || !ruler) return null;
      const durationMs = Number(ruler.getAttribute("aria-valuemax"));
      if (!Number.isFinite(durationMs) || durationMs <= 0) return null;
      return (durationMs / 1000) * (scroll.clientWidth / content.getBoundingClientRect().width);
    });
    expect(visibleDuration).not.toBeNull();
    expect(visibleDuration as number).toBeGreaterThan(0);
    expect(visibleDuration as number).toBeLessThan(0.5);
  } finally {
    await handle.close();
  }
});
