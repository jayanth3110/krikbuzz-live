// Fault injection for the isolated local test only.
import { createServer } from "node:http";
let attempts = 0;
createServer((req, res) => {
  req.resume();
  attempts++;
  if (attempts === 1) setTimeout(() => res.end("51|Invented hits 19."), 5200);
  else if (attempts === 2) res.end("51|Invented hits 19.");
  else res.writeHead(503).end();
}).listen(8898, "127.0.0.1", () => console.log("Local moderator ready"));
