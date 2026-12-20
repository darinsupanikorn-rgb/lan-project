"use client";

import { useState } from "react";

const MONSTERS = [
  { name: "เห็ดพิษ", emoji: "🍄", hp: 32, atk: 5, exp: 12 },
  { name: "ฟักทองอาละวาด", emoji: "🎃", hp: 46, atk: 7, exp: 18 },
  { name: "หมาป่าหิมะ", emoji: "🐺", hp: 60, atk: 9, exp: 24 },
  { name: "มังกรน้อย", emoji: "🐉", hp: 78, atk: 12, exp: 32 },
  { name: "ยักษ์ป่า", emoji: "🌳", hp: 96, atk: 15, exp: 42 },
];

type Player = { hp: number; maxHp: number; atk: number; level: number; exp: number; potions: number };
type Monster = { name: string; emoji: string; hp: number; maxHp: number; atk: number; exp: number };

function roll(a: number, b: number) {
  return a + Math.floor(Math.random() * (b - a + 1));
}

function needExp(level: number) {
  return level * 20;
}

function spawn(index: number, level: number): Monster {
  const base = MONSTERS[index % MONSTERS.length];
  const k = 1 + Math.floor(index / MONSTERS.length) * 0.6 + (level - 1) * 0.12;
  const hp = Math.round(base.hp * k);
  return {
    name: base.name,
    emoji: base.emoji,
    hp,
    maxHp: hp,
    atk: Math.round(base.atk * k),
    exp: Math.round(base.exp * k),
  };
}

const START: Player = { hp: 100, maxHp: 100, atk: 12, level: 1, exp: 0, potions: 3 };

export default function BuffaloRpg() {
  const [phase, setPhase] = useState<"idle" | "fight" | "over">("idle");
  const [pl, setPl] = useState<Player>(START);
  const [idx, setIdx] = useState(0);
  const [mon, setMon] = useState<Monster>(() => spawn(0, 1));
  const [log, setLog] = useState<string[]>([]);

  function start() {
    setPl(START);
    setIdx(0);
    setMon(spawn(0, 1));
    setLog(["ควายนักรบออกผจญภัย!"]);
    setPhase("fight");
  }

  function turn(kind: "atk" | "def" | "potion") {
    if (phase !== "fight") return;

    const p = { ...pl };
    const m = { ...mon };
    const lines: string[] = [];

    if (kind === "atk") {
      const dmg = roll(Math.max(2, p.atk - 2), p.atk + 3);
      m.hp -= dmg;
      lines.push(`คุณพุ่งชนด้วยเขาควาย — ${dmg} ดาเมจ`);
    } else if (kind === "def") {
      const heal = 5;
      p.hp = Math.min(p.maxHp, p.hp + heal);
      lines.push(`คุณตั้งการ์ด ฟื้น ${heal} HP`);
    } else {
      if (p.potions <= 0) return;
      p.potions -= 1;
      const heal = 35;
      p.hp = Math.min(p.maxHp, p.hp + heal);
      lines.push(`ดื่มน้ำยา ฟื้น ${heal} HP`);
    }

    if (m.hp > 0) {
      let mdmg = roll(Math.max(1, m.atk - 2), m.atk + 2);
      if (kind === "def") mdmg = Math.max(1, Math.round(mdmg * 0.4));
      p.hp -= mdmg;
      lines.push(`${m.name} สวนกลับ — ${mdmg} ดาเมจ`);
    }

    if (m.hp <= 0) {
      p.exp += m.exp;
      lines.push(`ชนะ ${m.name}! ได้ ${m.exp} EXP`);
      while (p.exp >= needExp(p.level)) {
        p.exp -= needExp(p.level);
        p.level += 1;
        p.maxHp += 12;
        p.atk += 3;
        p.hp = p.maxHp;
        p.potions += 1;
        lines.push(`เลเวลอัป! เป็นเลเวล ${p.level} (HP/พลังเพิ่ม, ได้น้ำยา 1)`.replace(/\)/, ")"));
      }
      const nextIdx = idx + 1;
      setIdx(nextIdx);
      setMon(spawn(nextIdx, p.level));
    } else {
      setMon(m);
    }

    if (p.hp <= 0) {
      p.hp = 0;
      lines.push("คุณหมดสติ…");
      setPhase("over");
    }

    setPl(p);
    setLog((l) => [...lines.reverse(), ...l].slice(0, 9));
  }

  return (
    <div className="rpg">
      <div className="rpg-arena">
        <div className="rpg-side">
          <div className="rpg-emoji" aria-hidden="true">
            🐃
          </div>
          <b>ควายนักรบ</b>
          <span className="rpg-sub">เลเวล {pl.level}</span>
          <div className="rpg-bar">
            <span className="hp" style={{ width: `${Math.max(0, (pl.hp / pl.maxHp) * 100)}%` }} />
          </div>
          <span className="rpg-num">
            {Math.max(0, pl.hp)} / {pl.maxHp} HP
          </span>
          <span className="rpg-num">
            EXP {pl.exp} / {needExp(pl.level)}
          </span>
        </div>

        <div className="rpg-vs">VS</div>

        <div className="rpg-side">
          <div className="rpg-emoji" aria-hidden="true">
            {mon.emoji}
          </div>
          <b>{mon.name}</b>
          <span className="rpg-sub">ศัตรูตัวที่ {idx + 1}</span>
          <div className="rpg-bar">
            <span className="enemy" style={{ width: `${Math.max(0, (mon.hp / mon.maxHp) * 100)}%` }} />
          </div>
          <span className="rpg-num">
            {Math.max(0, mon.hp)} / {mon.maxHp} HP
          </span>
          <span className="rpg-num">โจมตี {mon.atk}</span>
        </div>
      </div>

      {phase === "idle" && (
        <div className="mb-panel">
          <div className="mb-big" aria-hidden="true">
            🐃
          </div>
          <h2>ควายปราบมอน</h2>
          <p>สวมบทควายนักรบ ชนมอนสเตอร์ เก็บเลเวลไปเรื่อย ๆ</p>
          <button className="btn primary" type="button" onClick={start}>
            เริ่มออกเดินทาง
          </button>
        </div>
      )}

      {phase === "fight" && (
        <div className="rpg-controls">
          <button className="btn primary" type="button" onClick={() => turn("atk")}>
            🐃 ชน
          </button>
          <button className="btn" type="button" onClick={() => turn("def")}>
            🛡 ตั้งการ์ด
          </button>
          <button
            className="btn soft"
            type="button"
            onClick={() => turn("potion")}
            disabled={pl.potions <= 0}
          >
            🥤 น้ำยา ({pl.potions})
          </button>
        </div>
      )}

      {phase === "over" && (
        <div className="mb-panel">
          <div className="mb-big" aria-hidden="true">
            💤
          </div>
          <h2>จบการเดินทาง</h2>
          <div className="mb-result">
            <b>{pl.level}</b> เลเวล
          </div>
          <p>ปราบศัตรูไป {idx} ตัว</p>
          <button className="btn primary" type="button" onClick={start}>
            ออกเดินทางใหม่
          </button>
        </div>
      )}

      <div className="rpg-log" aria-live="polite">
        {log.map((line, i) => (
          <div className="rpg-line" key={i}>
            {line}
          </div>
        ))}
      </div>
    </div>
  );
}
