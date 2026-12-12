import esbuild from "esbuild";
import { cpSync, mkdirSync } from "node:fs";
mkdirSync("dist", { recursive: true });
await esbuild.build({ entryPoints: ["src/main.ts"], bundle: true, external: ["obsidian", "electron"], format: "cjs", target: "es2020", outfile: "dist/main.js", logLevel: "info" });
for (const f of ["manifest.json", "styles.css"]) cpSync(f, `dist/${f}`);
