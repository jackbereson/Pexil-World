import { chromium } from "playwright-core";
import fs from "node:fs/promises";

const catalog = process.argv.includes("--architecture");
const specs = catalog
  ? JSON.parse(await fs.readFile("src/architecture-catalog.json", "utf8")).map(
      (design) => [
        String(design.id),
        design.render,
        1,
        design.parcels
          ? { width: design.parcels[0], parts: design.components }
          : undefined,
      ],
    )
  : [
      ...[1, 2, 4, 6, 7].flatMap((level) => [
        [`home-${level}`, 0, level],
        [`commercial-${level}`, 1, level],
        [`industry-${level}`, 3, level],
      ]),
      ["warehouse", 10, 2],
      ["school", 147, 2],
      ["clinic", 148, 2],
      ["fire", 160, 2],
      ["police", 171, 2],
      ["park", 188, 1],
      ["waste", 194, 1],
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
  const directory = catalog
    ? "public/architecture-templates"
    : "public/build-templates";
  await fs.mkdir(directory, { recursive: true });
  for (const [name, url] of Object.entries(images))
    await fs.writeFile(
      `${directory}/${name}.webp`,
      Buffer.from(url.split(",")[1], "base64"),
    );
  console.log(
    `Rendered ${Object.keys(images).length} construction thumbnails.`,
  );
} finally {
  await browser.close();
}
