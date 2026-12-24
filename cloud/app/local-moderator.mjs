import { createServer } from "node:http";
import { load } from "../../server/model.ts";
const choose = await load();
if (!choose) throw Error("Set MODEL_PATH to the local GGUF file");
createServer(async (req, res) => {
  if (
    req.method !== "POST" ||
    (req.url !== "/moderate" &&
      req.url !== "/commentary" &&
      req.url !== "/ask") ||
    req.headers.host !== "127.0.0.1:8898"
  ) {
    res.writeHead(404).end();
    return;
  }
  try {
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 4096) throw Error();
    }
    const { prompt, options } = JSON.parse(body);
    if (req.url === "/commentary" || req.url === "/ask") {
      if (
        !Array.isArray(options) ||
        options.length > 4 ||
        !options.every((x) => typeof x === "string" && x.length < 250)
      )
        throw Error();
      res.end(await choose(prompt, options));
    } else res.end(await choose(prompt, ["safe", "abuse"]));
  } catch {
    res.writeHead(503).end();
  }
}).listen(8898, "127.0.0.1", () => console.log("Local moderator ready"));
