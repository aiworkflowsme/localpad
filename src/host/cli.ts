import { networkInterfaces } from "node:os";
import { readFileSync } from "node:fs";
import { LocalPadHost } from "./index.js";
const privateIPv4 = (ip: string) =>
  /^10\./.test(ip) ||
  /^192\.168\./.test(ip) ||
  /^172\.(1[6-9]|2\d|3[01])\./.test(ip);
const local = Object.values(networkInterfaces())
  .flat()
  .find(
    (n) => n?.family === "IPv4" && !n.internal && privateIPv4(n.address),
  )?.address;
const host = new LocalPadHost({
  address: process.env.LOCALPAD_HOST ?? local ?? "127.0.0.1",
  port: Number(process.env.PORT ?? 8787),
  approval: process.env.LOCALPAD_APPROVAL === "1",
  tlsCert: process.env.LOCALPAD_TLS_CERT
    ? readFileSync(process.env.LOCALPAD_TLS_CERT, "utf8")
    : "",
  tlsKey: process.env.LOCALPAD_TLS_KEY
    ? readFileSync(process.env.LOCALPAD_TLS_KEY, "utf8")
    : "",
});
await host.start();
console.log(
  `LocalPad host: ${host.hostUrl}\nOpen this private host link on this computer. Scan its QR with phones on the same Wi-Fi.`,
);
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, () => {
    void host.stop().then(() => process.exit(0));
  });
