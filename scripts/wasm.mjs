import { execFileSync } from "node:child_process";
import { mkdirSync, copyFileSync, existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
const stress = process.argv.includes("--stress");
const target = "wasm32-unknown-unknown";
execFileSync(
  "cargo",
  [
    "build",
    "--locked",
    "--release",
    "--target",
    target,
    "-p",
    "pixel_core",
    ...(stress ? ["--features", "random-jobs"] : []),
  ],
  { stdio: "inherit" },
);
const binary = resolve(
  process.env.CARGO_TARGET_DIR || "target",
  target,
  "release",
  "pixel_core.wasm",
);
const directory = stress ? "target/stress" : "src";
if (stress) {
  mkdirSync(directory, { recursive: true });
  for (const file of ["residents.ts", "engine.ts"])
    copyFileSync(resolve("src", file), resolve(directory, file));
}
const out = resolve(directory, "pixel_core.wasm");
const data = readFileSync(binary);
if (!WebAssembly.validate(data)) throw Error("Invalid pixel_core.wasm");
if (!existsSync(out) || !data.equals(readFileSync(out)))
  copyFileSync(binary, out);
