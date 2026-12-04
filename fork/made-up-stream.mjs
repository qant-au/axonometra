// Axonometra: a made-up Signal K server for the smoke checks. A WebSocket on a local port that says hello, sends
// every delta it has been given so far, and then each new one as it is given, to whoever is connected. It reads
// nothing a client sends: a subscription is taken as read. No boat's data is in here; a check makes up its own.
//
//   const stream = await madeUpStream();
//   stream.send({ context: "vessels.self", updates: [{ values: [{ path: "tanks.fuel.0.currentLevel", value: 0.5 }] }] });
//   page.goto(`...?signalk=${encodeURIComponent(stream.url)}`);
//   stream.close();

import { createHash } from "node:crypto";
import { createServer } from "node:http";

/** One unmasked text frame, as a server sends it (RFC 6455, section 5.2). */
function frame(text) {
  const body = Buffer.from(text);
  let head;
  if (body.length < 126) head = Buffer.from([0x81, body.length]);
  else if (body.length < 65536) head = Buffer.from([0x81, 126, body.length >> 8, body.length & 255]);
  else {
    head = Buffer.alloc(10);
    head[0] = 0x81;
    head[1] = 127;
    head.writeBigUInt64BE(BigInt(body.length), 2);
  }
  return Buffer.concat([head, body]);
}

export async function madeUpStream() {
  const sockets = new Set();
  const sent = [];
  const server = createServer((req, res) => res.writeHead(404).end());
  server.on("upgrade", (req, socket) => {
    // the handshake's answer (RFC 6455, section 4.2.2)
    const accept = createHash("sha1").update(`${req.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    socket.on("error", () => undefined);
    socket.on("close", () => sockets.delete(socket));
    socket.on("data", () => undefined);
    sockets.add(socket);
    socket.write(frame(JSON.stringify({ name: "made-up", version: "0", self: "vessels.self", roles: [] })));
    for (const delta of sent) socket.write(frame(JSON.stringify(delta)));
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return {
    /** The server's address, as the planner takes it. */
    url: `http://127.0.0.1:${server.address().port}`,
    /** How many clients are connected. */
    clients: () => sockets.size,
    send(delta) {
      sent.push(delta);
      for (const socket of sockets) socket.write(frame(JSON.stringify(delta)));
    },
    /** Drops every client and stops listening. */
    close() {
      for (const socket of sockets) socket.destroy();
      server.close();
    },
  };
}
