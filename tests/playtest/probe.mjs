import { open } from "./harness.mjs";
const h = await open("probe", { width: 960, height: 600 });
for (let i = 0; i < 30; i++) { await h.wait(30000); await h.shot("load " + i); if (i % 3 === 2) await h.shot("again"); }
await h.done();
