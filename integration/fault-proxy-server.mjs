// Test-only HTTP proxy in front of local Supabase. It forwards everything,
// websocket upgrades included, and can fail chosen REST paths on demand so the
// integration suite can prove a route fails closed on a failed database read.
//
// Control endpoint (never forwarded):
//   POST   /__fault  { path, method?, status, body? }  arm a path
//   DELETE /__fault                                    disarm everything
//   GET    /__fault                                    readiness probe
// A path matches when the request pathname starts with it. status 502 with no
// body answers a code-less gateway failure; status 500 with a PostgREST error
// body answers a coded one.
import http from "node:http";
import net from "node:net";

const target = new URL(process.env.FAULT_PROXY_TARGET ?? "");
const port = Number(process.env.FAULT_PROXY_PORT ?? 0);
if (!process.env.FAULT_PROXY_TARGET || !port) throw new Error("FAULT_PROXY_TARGET and FAULT_PROXY_PORT are required");

/** @type {{ path: string, method?: string, status: number, body?: unknown }[]} */
let faults = [];

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", "http://proxy");
  if (url.pathname === "/__fault") {
    if (request.method === "POST") {
      faults.push(JSON.parse(await readBody(request)));
    } else if (request.method === "DELETE") {
      faults = [];
    }
    // GET is the readiness probe.
    response.writeHead(204).end();
    return;
  }

  const fault = faults.find((candidate) => url.pathname.startsWith(candidate.path)
    && (!candidate.method || candidate.method === request.method));
  if (fault) {
    request.resume();
    response.writeHead(fault.status, { "content-type": "application/json" });
    response.end(fault.body === undefined ? "" : JSON.stringify(fault.body));
    return;
  }

  const upstream = http.request({
    hostname: target.hostname,
    port: target.port,
    path: request.url,
    method: request.method,
    headers: { ...request.headers, host: target.host },
  }, (upstreamResponse) => {
    response.writeHead(upstreamResponse.statusCode ?? 502, upstreamResponse.headers);
    upstreamResponse.pipe(response);
  });
  upstream.on("error", () => {
    if (!response.headersSent) response.writeHead(502);
    response.end();
  });
  request.pipe(upstream);
});

server.on("upgrade", (request, socket, head) => {
  const upstream = net.connect(Number(target.port), target.hostname, () => {
    const lines = [`${request.method} ${request.url} HTTP/1.1`];
    for (let i = 0; i < request.rawHeaders.length; i += 2) {
      const name = request.rawHeaders[i];
      lines.push(`${name}: ${name.toLowerCase() === "host" ? target.host : request.rawHeaders[i + 1]}`);
    }
    upstream.write(`${lines.join("\r\n")}\r\n\r\n`);
    upstream.write(head);
    socket.pipe(upstream).pipe(socket);
  });
  upstream.on("error", () => socket.destroy());
  socket.on("error", () => upstream.destroy());
});

server.listen(port, "127.0.0.1");
