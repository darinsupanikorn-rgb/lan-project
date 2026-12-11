/** ตัวสร้างโจทย์คณิตใช้ร่วมกันในเกมต่าง ๆ */

export type MbDifficulty = "easy" | "medium" | "hard";

export type MathQuestion = { text: string; answer: number; choices: number[] };

import wasmBase64 from "./math-engine/math-engine.wasm.base64";
type WasmCalc = (op: number, a: number, b: number) => number;
let calculate: WasmCalc | undefined;
function rustCalc(op: number, a: number, b: number): number {
  if (!calculate) {
    const bytes = Uint8Array.from(atob(wasmBase64), (c) => c.charCodeAt(0));
    const instance = new WebAssembly.Instance(new WebAssembly.Module(bytes));
    calculate = instance.exports.calc as WasmCalc;
  }
  return calculate(op, a, b);
}

/* สุ่มแบบกำหนด seed ได้ → ผู้เล่นสองคนได้โจทย์ชุดเดียวกัน */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeQuestion(
  level: number,
  difficulty: MbDifficulty,
  rnd: () => number,
): MathQuestion {
  const cfg =
    difficulty === "easy"
      ? { max: 12, mul: 6, div: false }
      : difficulty === "hard"
        ? { max: 90, mul: 12, div: true }
        : { max: 30, mul: 10, div: true };

  const ops = ["+", "-", "×", ...(cfg.div && level >= 2 ? ["÷"] : [])];
  const op = ops[Math.floor(rnd() * ops.length)];
  const max = Math.min(cfg.max + (level - 1) * 6, 200);
  let a = 1 + Math.floor(rnd() * max);
  let b = 1 + Math.floor(rnd() * Math.max(2, Math.floor(max / 2)));
  let answer = 0;

  if (op === "+") {
    answer = rustCalc(0, a, b);
  } else if (op === "-") {
    if (b > a) [a, b] = [b, a];
    answer = rustCalc(1, a, b);
  } else if (op === "×") {
    a = 2 + Math.floor(rnd() * cfg.mul);
    b = 2 + Math.floor(rnd() * cfg.mul);
    answer = rustCalc(2, a, b);
  } else {
    b = 2 + Math.floor(rnd() * 9);
    answer = 2 + Math.floor(rnd() * 10);
    a = b * answer;
    answer = rustCalc(3, a, b);
  }

  const set = new Set<number>([answer]);
  while (set.size < 4) {
    const spread = Math.max(4, Math.round(answer * 0.5));
    const v = Math.max(0, answer + Math.round((rnd() - 0.5) * 2 * spread));
    set.add(v === answer ? answer + spread : v);
  }

  const choices = [...set].sort(() => rnd() - 0.5);
  return { text: `${a} ${op} ${b}`, answer, choices };
}
