// Regenerates the product illustrations in assets/images from js/data.js.
import { writeFileSync, readFileSync } from "node:fs";
import vm from "node:vm";
import { pieceSVG } from "./tools/gen-art.mjs";

const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(readFileSync("./js/data.js", "utf8"), ctx);
for (const p of ctx.window.SC_DATA.products) {
  writeFileSync("./assets/images/" + p.id + ".svg", pieceSVG(p));
}
console.log("Generated", ctx.window.SC_DATA.products.length, "product illustrations");
