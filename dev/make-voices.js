// Records the spoken alerts in sounds/: "<boon> down" for each of the twelve boons, with a
// Windows text-to-speech voice, as 16-bit mono PCM WAV (what axidps plays: at most 512 KB and
// 10 s). Windows only; nothing is downloaded.
//
//   node dev/make-voices.js [voice]     (default: Microsoft Zira Desktop)
"use strict";
const fs = require("fs");
const path = require("path");
const {spawnSync} = require("child_process");
const M = require("../model.js");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "sounds");
const voice = process.argv[2] || "Microsoft Zira Desktop";
fs.mkdirSync(OUT, {recursive: true});

const q = s => `'${s.replace(/'/g, "''")}'`;
const lines = [
  "Add-Type -AssemblyName System.Speech",
  "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer",
  `$s.SelectVoice(${q(voice)})`,
  "$s.Rate = 1",
  "$f = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(22050, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)",
];
for (const b of M.BOONS) {
  lines.push(`$s.SetOutputToWaveFile(${q(path.join(OUT, `${b.name.toLowerCase()}.wav`))}, $f)`, `$s.Speak(${q(`${b.name} down`)})`);
}
lines.push("$s.SetOutputToNull()", "$s.Dispose()");
// Windows PowerShell (5.1) has System.Speech; PowerShell 7 does not.
const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "-"], {input: lines.join("\n"), encoding: "utf8"});
if (r.status !== 0) {
  console.error(r.stderr || r.stdout);
  process.exit(1);
}

// The voice leaves silence before and after the words: cut it to 30 ms each side, so the name
// is heard at once and the next alert can follow sooner. Writes a plain 44-byte-header WAV.
function trim(file) {
  const w = fs.readFileSync(file);
  const fmt = w.indexOf("fmt "), data = w.indexOf("data");
  const rate = w.readUInt32LE(fmt + 12), len = w.readUInt32LE(data + 4);
  const samples = new Int16Array(len / 2);
  for (let i = 0; i < samples.length; i++) samples[i] = w.readInt16LE(data + 8 + i * 2);
  const loud = i => Math.abs(samples[i]) > 600;
  let a = 0, z = samples.length - 1;
  while (a < z && !loud(a)) a++;
  while (z > a && !loud(z)) z--;
  const pad = Math.round(rate * 0.03);
  a = Math.max(0, a - pad);
  z = Math.min(samples.length - 1, z + pad);
  const n = z - a + 1;
  const out = Buffer.alloc(44 + n * 2);
  out.write("RIFF", 0); out.writeUInt32LE(36 + n * 2, 4); out.write("WAVEfmt ", 8);
  out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22);
  out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
  out.write("data", 36); out.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) out.writeInt16LE(samples[a + i], 44 + i * 2);
  fs.writeFileSync(file, out);
}

// Each file: trimmed, then a PCM WAV axidps accepts.
for (const b of M.BOONS) {
  const f = path.join(OUT, `${b.name.toLowerCase()}.wav`);
  trim(f);
  const w = fs.readFileSync(f);
  const fmt = w.indexOf("fmt ");
  const data = w.indexOf("data");
  const pcm = w.readUInt16LE(fmt + 8), channels = w.readUInt16LE(fmt + 10), rate = w.readUInt32LE(fmt + 12), bits = w.readUInt16LE(fmt + 22);
  const seconds = w.readUInt32LE(data + 4) / (rate * channels * bits / 8);
  const ok = w.toString("ascii", 0, 4) === "RIFF" && pcm === 1 && bits === 16 && w.length <= 512 * 1024 && seconds <= 10;
  console.log(`${ok ? "ok " : "BAD"} sounds/${path.basename(f)}  ${(w.length / 1024).toFixed(1)} KB  ${seconds.toFixed(2)} s`);
  if (!ok) process.exitCode = 1;
}
