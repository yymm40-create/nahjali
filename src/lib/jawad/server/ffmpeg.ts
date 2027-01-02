// The site's own video tool (a static ffmpeg, installed with the packages for the server's system only): frames read from
// a video and its sound put back beside new ones. Server only; the routes that use it name its file in next.config.ts.

import { spawn } from "node:child_process";
import { accessSync, chmodSync, constants, copyFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const INSTALLED = path.join(process.cwd(), "node_modules/@ffmpeg-installer/linux-x64/ffmpeg");
/** Its file on the server; on a computer that has its own, that one. */
const bin = () => process.env.FFMPEG_PATH || (existsSync(/* turbopackIgnore: true */ INSTALLED) ? runnable() : process.platform === "linux" ? null : "ffmpeg");
/** (shipped without its right to run, it is copied once to where it can be given it) */
function runnable(): string {
  try {
    accessSync(/* turbopackIgnore: true */ INSTALLED, constants.X_OK);
    return INSTALLED;
  } catch {
    const copy = path.join(tmpdir(), "jawad-ffmpeg");
    if (!existsSync(copy)) copyFileSync(/* turbopackIgnore: true */ INSTALLED, copy);
    chmodSync(copy, 0o755);
    return copy;
  }
}

/** Runs it on arguments of our own making (no shell); answers with what it wrote to its output. */
export async function ffmpeg(args: string[], o: { input?: Buffer; timeoutMs?: number } = {}): Promise<Buffer> {
  const file = bin();
  if (!file) throw new Error("ffmpeg is not installed");
  return new Promise((ok, no) => {
    const p = spawn(file, ["-hide_banner", "-loglevel", "error", "-nostdin", ...args], { stdio: [o.input ? "pipe" : "ignore", "pipe", "pipe"] });
    const out: Buffer[] = [];
    let err = "";
    const timer = setTimeout(() => p.kill("SIGKILL"), o.timeoutMs ?? 120_000);
    p.stdout!.on("data", (b: Buffer) => out.push(b));
    p.stderr!.on("data", (b: Buffer) => (err = (err + b.toString()).slice(-2000)));
    p.on("error", (e) => (clearTimeout(timer), no(e)));
    p.on("close", (code) => (clearTimeout(timer), code === 0 ? ok(Buffer.concat(out)) : no(new Error(`ffmpeg ${code}: ${err}`))));
    if (o.input) {
      p.stdin!.on("error", () => {});
      p.stdin!.end(o.input);
    }
  });
}

/** Whether it can run here (it costs nothing to ask). */
export const ffmpegReady = () => ffmpeg(["-version"], { timeoutMs: 15_000 }).then((b) => b.length > 0, (e) => (console.error("ffmpeg", e), false));
