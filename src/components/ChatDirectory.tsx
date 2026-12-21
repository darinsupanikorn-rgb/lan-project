"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import Avatar from "@/components/Avatar";
import { timeAgo } from "@/lib/format";
import type { Conversation, UserView } from "@/lib/queries";

/** หน้า /chat — แผง "ข้อความ" แบบ Messenger: ช่องค้นหา + แท็บ ทั้งหมด/ล่าสุด + รายการแชท */
export default function ChatDirectory({
  convos,
  others,
}: {
  convos: Conversation[];
  others: UserView[];
}) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"all" | "recent">("recent");

  const q = query.trim().toLowerCase();
  const matchUser = (u: UserView) =>
    !q || u.name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q);
  const matchConvo = (c: Conversation) =>
    matchUser(c.user) || c.last.toLowerCase().includes(q);

  const filteredConvos = useMemo(
    () => convos.filter(matchConvo),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [convos, q],
  );
  const filteredOthers = useMemo(
    () => others.filter(matchUser),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [others, q],
  );

  return (
    <div className="chat-dir">
      <h1 className="chat-dir-title">ข้อความ</h1>

      <label className="chat-search">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ค้นหาชื่อหรือ @username"
          aria-label="ค้นหาบทสนทนา"
          autoComplete="off"
        />
        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="6.5" />
          <path d="m16 16 4 4" />
        </svg>
      </label>

      <div className="chat-tabs" role="tablist" aria-label="มุมมองรายชื่อ">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "all"}
          className={`chat-tab ${tab === "all" ? "on" : ""}`}
          onClick={() => setTab("all")}
        >
          ทั้งหมด
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "recent"}
          className={`chat-tab ${tab === "recent" ? "on" : ""}`}
          onClick={() => setTab("recent")}
        >
          ล่าสุด
        </button>
      </div>

      {tab === "recent" ? (
        <div className="chat-list chat-dir-list" role="tabpanel">
          {filteredConvos.length === 0 ? (
            <p className="empty">ยังไม่มีบทสนทนา — เลือกแท็บ “ทั้งหมด” เพื่อเริ่มทักใครสักคน</p>
          ) : (
            filteredConvos.map((c) => (
              <Link className="chat-row mv-row" href={`/chat/${c.user.username}`} key={c.user.id}>
                <Avatar user={c.user} />
                <span className="chat-row-main">
                  <span className="chat-row-top">
                    <span className="chat-row-name">{c.user.name}</span>
                    <span className="chat-row-time">{timeAgo(c.lastAt)}</span>
                  </span>
                  <span className="chat-row-last">{c.last}</span>
                </span>
                {c.unread > 0 && <span className="side-badge">{c.unread}</span>}
              </Link>
            ))
          )}
        </div>
      ) : (
        <div className="chat-list chat-dir-list" role="tabpanel">
          {filteredOthers.length === 0 ? (
            <p className="empty">ไม่พบนักพัฒนาที่ตรงกับคำค้น</p>
          ) : (
            filteredOthers.map((u) => (
              <Link className="chat-row mv-row" href={`/chat/${u.username}`} key={u.id}>
                <Avatar user={u} />
                <span className="chat-row-main">
                  <span className="chat-row-top">
                    <span className="chat-row-name">{u.name}</span>
                  </span>
                  <span className="chat-row-last">
                    @{u.username} · {u.projects} ผลงาน
                  </span>
                </span>
              </Link>
            ))
          )}
        </div>
      )}
    </div>
  );
}
