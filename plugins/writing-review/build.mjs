import { build } from "esbuild";
import { readFile } from "node:fs/promises";

// Keep the engine offline and off the UI thread, including during initialization.
const worker = await build({
  entryPoints: ["src/proofreader.ts"],
  bundle: true,
  write: false,
  format: "iife",
  target: "es2022",
  minify: true,
  define: { process: "undefined", "import.meta.url": "self.location.href" },
});

const licenses = await Promise.all(["harper.js", "fflate"].map(async (name) => {
  const license = await readFile(`node_modules/${name}/LICENSE`, "utf8");
  return `${name}\n${license}`;
}));
licenses.unshift("Writing Review\n" + await readFile("../../LICENSE", "utf8"));

await build({
  entryPoints: ["src/main.ts"],
  bundle: true,
  format: "cjs",
  external: ["obsidian"],
  target: "es2022",
  outfile: "main.js",
  banner: { js: `/*\n${licenses.join("\n")}\n*/` },
  define: { PROOFREADER_SOURCE: JSON.stringify(worker.outputFiles[0].text) },
});
