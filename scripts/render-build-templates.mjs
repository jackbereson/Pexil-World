import { chromium } from "playwright-core";
import fs from "node:fs/promises";

const specs = [
  ...[1, 2, 4, 6, 7].flatMap((level) => [
    [`home-${level}`, 0, level],
    [`commercial-${level}`, 1, level],
    [`industry-${level}`, 3, level],
  ]),
  ["warehouse", 10, 2],
  ["school", 4, 2],
  ["clinic", 2, 2],
  ["fire", 7, 2],
  ["police", 12, 2],
  ["park", 9, 1],
  ["waste", 10, 1],
  ["research", 23, 2],
  ["spaceport", 8, 1],
  ["life-support", 2, 1],
  ["solar", 6, 1],
];
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage();
  await page.goto("http://localhost:5194/");
  const images = await page.evaluate(async (entries) => {
    const { renderBuildTemplates } =
      await import("/scripts/render-build-templates.ts");
    return renderBuildTemplates(entries);
  }, specs);
  await fs.mkdir("public/build-templates", { recursive: true });
  for (const [name, url] of Object.entries(images))
    await fs.writeFile(
      `public/build-templates/${name}.webp`,
      Buffer.from(url.split(",")[1], "base64"),
    );
  console.log(
    `Rendered ${Object.keys(images).length} construction thumbnails.`,
  );
} finally {
  await browser.close();
}
