// Lets node run the sources as written: "./core" -> "./core.ts".
import { registerHooks } from "node:module";
registerHooks({ resolve: (s, c, next) => next(/^\.\.?\//.test(s) && !/\.\w+$/.test(s) ? s + ".ts" : s, c) });
