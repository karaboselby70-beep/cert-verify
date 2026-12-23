// Tiny static server for the verifier page: node scripts/serve.js [port]
const http = require("http");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const allowed = [path.join(root, "web"), path.join(root, "lib")];
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
const port = Number(process.argv[2] || process.env.PORT || 8080);

http.createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const rel = urlPath === "/" ? "web/index.html" : urlPath.startsWith("/lib/") ? urlPath.slice(1) : path.join("web", urlPath);
  const file = path.resolve(root, rel);
  if (!allowed.some((dir) => file.startsWith(dir + path.sep)) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404).end("Not found");
    return;
  }
  res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
}).listen(port, () => console.log(`Verifier running at http://localhost:${port}`));
