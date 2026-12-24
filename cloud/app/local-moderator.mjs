import { createServer } from "node:http";
import { load } from "../../server/model.ts";
const choose = await load();
if (!choose) throw Error("Set MODEL_PATH to the local GGUF file");
createServer(async (req, res) => {
  if (
    req.method !== "POST" ||
    req.url !== "/moderate" ||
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
    const { prompt } = JSON.parse(body);
    res.end(await choose(prompt, ["safe", "abuse"]));
  } catch {
    res.writeHead(503).end();
  }
}).listen(8898, "127.0.0.1", () => console.log("Local moderator ready"));
