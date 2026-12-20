import { chromium } from "playwright-core";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const p = await b.newPage({ viewport: { width: 1360, height: 820 } });
p.on("console", (m) => {
  if (m.type() === "error") console.log(m.text());
});
p.on("pageerror", console.error);
await p.goto("http://localhost:5194/?mode=sandbox");
await p.waitForSelector("#scale:not(:empty)");
await p.waitForSelector('canvas[data-pending="0"]');
await p.screenshot({ path: "city.png" });
await p.click("#in");
await p.click("#in");
await p.screenshot({ path: "near.png" });
await p.click("#night");
await p.screenshot({ path: "night.png" });
await p.click("#day");
await p.click("#home");
await p.click("#out");
await p.click("#out");
await p.waitForSelector('canvas[data-pending="0"]');
await p.screenshot({ path: "far.png" });
await b.close();
