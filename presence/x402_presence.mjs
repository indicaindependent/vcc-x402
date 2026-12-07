// x402_presence.mjs - keeps the x402 Discord bot shown as Online. Gateway presence only:
// intents 0 (reads no messages, no members), never sends messages. Commands stay HTTP via the worker.
import fs from "node:fs";
const TOKEN = (fs.readFileSync(process.env.HOME + "/.secrets/x402_bot.env", "utf8").match(/^X402_BOT_TOKEN=(.+)$/m) || [])[1]?.trim();
if (!TOKEN) { console.error("no token"); process.exit(2); }
const URL = "wss://gateway.discord.gg/?v=10&encoding=json";
let seq = null, hb = null, acked = true, backoff = 5000;
const log = (...a) => console.log(new Date().toISOString(), ...a);
function connect() {
  const ws = new WebSocket(URL);
  ws.onmessage = (ev) => {
    const p = JSON.parse(ev.data);
    if (p.s != null) seq = p.s;
    if (p.op === 10) {
      clearInterval(hb); acked = true;
      hb = setInterval(() => { if (!acked) { log("missed ack, reconnect"); try { ws.close(4000); } catch {} return; } acked = false; ws.send(JSON.stringify({ op: 1, d: seq })); }, p.d.heartbeat_interval);
      ws.send(JSON.stringify({ op: 2, d: { token: TOKEN, intents: 0, properties: { os: "linux", browser: "x402-presence", device: "x402-presence" },
        presence: { status: "online", since: null, afk: false, activities: [{ name: "Custom Status", type: 4, state: "Use /tip in #bot-commands" }] } } }));
    } else if (p.op === 11) acked = true;
    else if (p.op === 1) ws.send(JSON.stringify({ op: 1, d: seq }));
    else if (p.op === 0 && p.t === "READY") { backoff = 5000; log("READY as", p.d.user.username, "guilds", p.d.guilds.length); }
    else if (p.op === 7 || p.op === 9) { log("op", p.op, "reconnect"); try { ws.close(4000); } catch {} }
  };
  ws.onclose = (ev) => {
    clearInterval(hb); log("closed", ev.code);
    if ([4004, 4010, 4011, 4012, 4013, 4014].includes(ev.code)) { log("fatal close, exiting"); process.exit(3); }
    setTimeout(connect, backoff); backoff = Math.min(backoff * 2, 300000);
  };
  ws.onerror = () => {};
}
connect();
