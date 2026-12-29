"use client";

import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import {
  createMediaUploadAction,
  createProjectAction,
  updateProjectAction,
  type ProjectFormState,
  type ProjectFormValues,
} from "@/app/actions";
import PendingSubmit from "@/components/PendingSubmit";
import ProjectCard from "@/components/ProjectCard";
import { hasIllegalGuaranteeClaim, isUploadFilePath, isValidProjectUrl } from "@/lib/links";
import type { ProjectView } from "@/lib/queries";

const ERRORS: Record<string, string> = {
  cover: "ภาพปกไม่ผ่าน — ต้องเป็น PNG/JPG/WebP/GIF และไม่เกิน 4 MB",
  video: "วิดีโอไม่ผ่าน — ต้องเป็น MP4/WebM และไม่เกิน 12 MB",
  missing: "กรอกชื่อโปรเจคและคำอธิบายสั้นให้ครบ",
  desc: "กรุณาเขียนรายละเอียดโปรเจค",
  url: "ลิงก์ไม่ถูกต้อง — ใช้ลิงก์สาธารณะ (http/https) หรือ path ในเว็บที่เริ่มด้วย / เท่านั้น ลิงก์ localhost และ IP ส่วนตัวใช้ไม่ได้",
  videourl: "ช่องลิงก์วิดีโอใช้ path /uploads/ ไม่ได้ — กรุณาอัปโหลดไฟล์วิดีโอผ่านช่องอัปโหลดแทน",
  claim: "ข้อความนี้อ้างการรับประกันทางกฎหมายไม่ได้ — กรุณาแก้ไขถ้อยคำแล้วลองอีกครั้ง",
  upload: "อัปโหลดไฟล์ไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง",
  slow: "ขออัปโหลดถี่เกินไป — รอสักครู่แล้วลองใหม่",
  project_slow: "สร้างโปรเจคถี่เกินไป — จำกัด 10 โปรเจค/ชั่วโมงต่อบัญชี กรุณารอสักครู่แล้วลองใหม่",
  cap: "บัญชีนี้สร้างโปรเจคครบเพดานสูงสุด 50 โปรเจคแล้ว — กรุณาลบโปรเจคที่ไม่ใช้ก่อนสร้างเพิ่ม",
};

/**
 * อัปไฟล์ตรงจากเบราว์เซอร์ขึ้น Storage (ไม่ผ่าน Vercel Function ที่จำกัด 4.5 MB)
 * คืนชื่อไฟล์ที่เซิร์ฟเวอร์ออกให้ · "fallback" = ไม่มี Storage ให้ส่งไฟล์ไปกับฟอร์มแบบเดิม · หรือรหัส error
 */
async function uploadDirect(file: File, kind: "image" | "video"): Promise<{ name?: string; fallback?: boolean; error?: string }> {
  const ticket = await createMediaUploadAction(kind, file.type, file.size);
  if (!ticket.ok) return ticket.error === "unconfigured" ? { fallback: true } : { error: ticket.error };
  try {
    const res = await fetch(ticket.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": file.type, "x-upsert": "false" },
      body: file,
    });
    if (!res.ok) return { error: "upload" };
    return { name: ticket.name };
  } catch {
    return { error: "upload" };
  }
}

const STEPS = ["แอปนี้คืออะไร", "เล่าเพิ่มอีกนิด", "ใส่รูปและลิงก์", "ดูก่อนเผยแพร่"] as const;
const LAST = STEPS.length - 1;
/** error จากเซิร์ฟเวอร์/ฟอร์ม → ขั้นที่ต้องกลับไปแก้ */
const ERROR_STEP: Record<string, number> = {
  title: 0, tagline: 0, missing: 0, claim: 0, description: 1, desc: 1,
  cap: LAST, project_slow: LAST,
  liveUrl: 2, repoUrl: 2, videoUrl: 2, cover: 2, video: 2, url: 2, videourl: 2, upload: 2, slow: 2,
};

const GRADIENTS: { key: string; label: string }[] = [
  { key: "g1", label: "น้ำเงินเข้ม" },
  { key: "g2", label: "เขียวทะเล" },
  { key: "g3", label: "น้ำเงิน" },
  { key: "g4", label: "เขียว" },
  { key: "g5", label: "ฟ้าสด" },
  { key: "g6", label: "เขียวทะเลเข้ม" },
  { key: "g7", label: "น้ำเงินเทา" },
  { key: "g8", label: "ฟ้าเขียวทะเล" },
];

const DRAFT_KEY = "lan-project-draft";
type Draft = ProjectFormValues & { hadFile: boolean };

function keepDraft(draft: Draft): boolean {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...draft, at: Date.now() }));
    return true;
  } catch {
    return false;
  }
}

/** อ่านแล้วลบทันที — ร่างใช้ครั้งเดียว และทิ้งถ้าเกิน 1 วัน (กันคนอื่นที่ใช้เครื่องเดียวกันเจอ) */
function takeDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    localStorage.removeItem(DRAFT_KEY);
    const d = JSON.parse(raw ?? "null") as Record<string, unknown> | null;
    if (!d || typeof d.at !== "number" || Date.now() - d.at > 86_400_000) return null;
    const text = (k: string) => (typeof d[k] === "string" ? (d[k] as string) : "");
    return {
      title: text("title"), tagline: text("tagline"), description: text("description"), problem: text("problem"),
      category: text("category") || "เครื่องมือ", status: text("status") || "live", gradient: text("gradient") || "g1",
      liveUrl: text("liveUrl"), repoUrl: text("repoUrl"), videoUrl: text("videoUrl"), tech: text("tech"),
      hadFile: d.hadFile === true,
    };
  } catch {
    return null;
  }
}

export type ProjectFormUser = {
  username: string;
  name: string;
  initial: string;
  avatar: [string, string];
};

export default function ProjectForm({
  mode,
  slug,
  initial,
  existingCoverUrl = "",
  categories,
  currentUser,
}: {
  mode: "create" | "edit";
  slug?: string;
  initial: ProjectFormValues;
  existingCoverUrl?: string;
  categories: string[];
  /** ไม่มี = ผู้เยี่ยมชม: กรอกได้ครบทุกขั้น แล้วค่อยเข้าสู่ระบบตอนเผยแพร่ */
  currentUser: ProjectFormUser | null;
}) {
  const router = useRouter();
  const action = mode === "edit" ? updateProjectAction : createProjectAction;
  const [state, formAction, isPending] = useActionState<ProjectFormState, FormData>(action, null);
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);

  const [step, setStep] = useState(0);
  const headRef = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const movedAt = useRef(0);
  useEffect(() => {
    if (!moved.current) return;
    headRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [step]);
  function goTo(n: number) {
    moved.current = true;
    movedAt.current = Date.now();
    setStep(n);
  }

  const [title, setTitle] = useState(initial.title);
  const [tagline, setTagline] = useState(initial.tagline);
  const [problem, setProblem] = useState(initial.problem);
  const [description, setDescription] = useState(initial.description);
  const [status, setStatus] = useState(initial.status);
  const [gradient, setGradient] = useState(initial.gradient || "g1");
  const [liveUrl, setLiveUrl] = useState(initial.liveUrl);
  const [repoUrl, setRepoUrl] = useState(initial.repoUrl);
  const [videoUrl, setVideoUrl] = useState(initial.videoUrl);
  const [tech, setTech] = useState(initial.tech);
  const customInitial = initial.category && !categories.includes(initial.category);
  const [catMode, setCatMode] = useState<"list" | "custom">(customInitial ? "custom" : "list");
  const [category, setCategory] = useState(initial.category || "เครื่องมือ");
  const [customCategory, setCustomCategory] = useState(customInitial ? initial.category : "");
  const [allCats, setAllCats] = useState(false);
  const shownCats = allCats ? categories : categories.filter((c, i) => i < 6 || c === category);
  const finalCategory = catMode === "custom" ? customCategory : category;

  const [coverPreview, setCoverPreview] = useState("");
  const coverUrlRef = useRef<string>("");

  // คืนค่าที่กรอกไว้จาก server (state.values) กลับลงช่องต่าง ๆ โดยไม่แตะไฟล์
  // (render-phase adjustment ตามแบบ React สำหรับค่าที่เปลี่ยนจาก action state)
  const [syncedValues, setSyncedValues] = useState<ProjectFormValues | undefined>(undefined);
  if (state?.values && state.values !== syncedValues) {
    const v = state.values;
    setSyncedValues(v);
    if (state.error) setStep(ERROR_STEP[state.error] ?? 0);
    setTitle(v.title);
    setTagline(v.tagline);
    setDescription(v.description);
    setProblem(v.problem);
    setStatus(v.status);
    setGradient(v.gradient || "g1");
    setLiveUrl(v.liveUrl);
    setRepoUrl(v.repoUrl);
    setVideoUrl(v.videoUrl);
    setTech(v.tech);
    if (categories.includes(v.category)) {
      setCatMode("list");
      setCategory(v.category);
    } else {
      setCatMode("custom");
      setCustomCategory(v.category);
    }
  }

  /* ── ร่างในเครื่อง: เก็บเฉพาะข้อความ (ไฟล์ต้องเลือกใหม่) ─────────────── */
  const [restored, setRestored] = useState<"" | "text" | "file">("");
  useEffect(() => {
    if (mode !== "create" || !currentUser) return;
    const draft = takeDraft();
    if (!draft) return;
    // อ่าน localStorage ได้หลัง hydrate เท่านั้น จึงต้องตั้งค่าในนี้
    /* eslint-disable react-hooks/set-state-in-effect */
    setTitle(draft.title);
    setTagline(draft.tagline);
    setProblem(draft.problem);
    setDescription(draft.description);
    setStatus(draft.status);
    setGradient(draft.gradient);
    setLiveUrl(draft.liveUrl);
    setRepoUrl(draft.repoUrl);
    setVideoUrl(draft.videoUrl);
    setTech(draft.tech);
    if (categories.includes(draft.category)) setCategory(draft.category);
    else {
      setCatMode("custom");
      setCustomCategory(draft.category);
    }
    setStep(draft.hadFile ? 2 : LAST);
    setRestored(draft.hadFile ? "file" : "text");
    /* eslint-enable react-hooks/set-state-in-effect */
    // eslint-disable-next-line react-hooks/exhaustive-deps -- คืนร่างครั้งเดียวตอนเปิดหน้า
  }, []);

  function onCoverChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (coverUrlRef.current) URL.revokeObjectURL(coverUrlRef.current);
    if (file) {
      const url = URL.createObjectURL(file);
      coverUrlRef.current = url;
      setCoverPreview(url);
    } else {
      coverUrlRef.current = "";
      setCoverPreview("");
    }
  }

  /** ตรวจเฉพาะช่องของขั้นที่ระบุ (ไม่ระบุ = ตรวจทั้งฟอร์มก่อนส่ง) */
  function validate(only?: number) {
    const errs: Record<string, string> = {};
    if (!title.trim()) errs.title = "ใส่ชื่อโปรเจคก่อน";
    if (!tagline.trim()) errs.tagline = "บอกสั้น ๆ ว่าทำอะไรได้บ้าง";
    if (!description.trim()) errs.description = ERRORS.desc;
    if (liveUrl && !isValidProjectUrl(liveUrl)) errs.liveUrl = ERRORS.url;
    if (repoUrl && !isValidProjectUrl(repoUrl)) errs.repoUrl = ERRORS.url;
    if (videoUrl && isUploadFilePath(videoUrl)) errs.videoUrl = ERRORS.videourl;
    else if (videoUrl && !isValidProjectUrl(videoUrl)) errs.videoUrl = ERRORS.url;
    if (hasIllegalGuaranteeClaim(title, tagline, description, problem, finalCategory)) {
      errs.claim = ERRORS.claim;
    }
    const found = Object.entries(errs).filter(([k]) => only === undefined || ERROR_STEP[k] === only);
    setClientErrors(Object.fromEntries(found));
    return found.map(([k]) => ERROR_STEP[k]);
  }

  function next() {
    if (validate(step).length === 0) goTo(step + 1);
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    // กด Enter กลางทาง = ไปขั้นถัดไป ไม่ใช่ส่งฟอร์ม
    if (mode === "create" && step < LAST) {
      e.preventDefault();
      next();
      return;
    }
    // แตะ "ถัดไป" ซ้ำเร็ว ๆ ต้องไม่กลายเป็นกดเผยแพร่
    if (mode === "create" && Date.now() - movedAt.current < 600) {
      e.preventDefault();
      return;
    }
    const bad = validate();
    if (bad.length > 0) {
      e.preventDefault();
      goTo(Math.min(...bad));
      return;
    }

    const form = e.currentTarget;
    const data = new FormData(form);

    if (!currentUser) {
      e.preventDefault();
      const hadFile = ["cover", "video"].some((f) => (data.get(f) as File | null)?.size);
      const kept = keepDraft({
        title, tagline, description, problem, category: finalCategory, status, gradient,
        liveUrl, repoUrl, videoUrl, tech, hadFile,
      });
      if (kept) router.push("/login?next=/new");
      else setClientErrors({ claim: "เบราว์เซอร์นี้เก็บร่างไม่ได้ เข้าสู่ระบบก่อนแล้วค่อยกรอกนะ ไม่งั้นข้อความจะหาย" });
      return;
    }

    // มีไฟล์แนบ → อัปตรงขึ้น Storage ก่อน แล้วค่อยส่งฟอร์มพร้อมชื่อไฟล์ (ไม่ส่งตัวไฟล์ผ่านเซิร์ฟเวอร์)
    const files = (["cover", "video"] as const)
      .map((field) => ({ field, file: data.get(field) }))
      .filter((x): x is { field: "cover" | "video"; file: File } => x.file instanceof File && x.file.size > 0);
    if (files.length === 0) return; // ไม่มีไฟล์ — ให้ฟอร์มส่งตามปกติ

    e.preventDefault();
    setUploading(true);
    void (async () => {
      try {
        for (const { field, file } of files) {
          const kind = field === "cover" ? "image" : "video";
          const result = await uploadDirect(file, kind);
          if (result.fallback) continue; // ไม่มี Storage (dev) — ส่งไฟล์ไปกับฟอร์มเหมือนเดิม
          if (result.error || !result.name) {
            goTo(2);
            const errKey = result.error && ERRORS[result.error] ? result.error : field;
            setClientErrors({ claim: ERRORS[errKey] ?? ERRORS[field] });
            return;
          }
          data.delete(field);
          data.set(field === "cover" ? "coverUploaded" : "videoUploaded", result.name);
        }
        startTransition(() => formAction(data));
      } finally {
        setUploading(false);
      }
    })();
  }

  const serverError = state?.error ? ERRORS[state.error] : undefined;
  const topError = clientErrors.claim ?? serverError;

  const previewLinks: ProjectView["links"] = [];
  if (liveUrl.trim()) previewLinks.push({ kind: "live", label: "เปิดเว็บไซต์ ↗", href: liveUrl.trim() });
  if (repoUrl.trim()) previewLinks.push({ kind: "repo", label: "ดูโค้ด ↗", href: repoUrl.trim() });

  const previewProject: ProjectView = {
    id: "preview",
    slug: "preview",
    author: {
      ...(currentUser ?? { username: "", name: "คุณ", initial: "ค", avatar: ["#2251e8", "#12a065"] }),
      avatarUrl: "",
      coverUrl: "",
    } as ProjectView["author"],
    title: title.trim() || "ชื่อโปรเจคของคุณ",
    tagline: tagline.trim() || "ทำอะไรได้บ้าง จะแสดงตรงนี้",
    description,
    problem,
    category: finalCategory.trim() || "เครื่องมือ",
    status: (["live", "building", "idea"].includes(status) ? status : "live") as ProjectView["status"],
    free: true,
    emoji: "",
    gradient,
    likes: 0,
    comments: 0,
    views: 0,
    plays: 0,
    forks: 0,
    published: new Date().toISOString(),
    updated: new Date().toISOString(),
    pinned: false,
    tech: tech.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 10),
    features: [],
    coverUrl: coverPreview || existingCoverUrl || "",
    videoUrl: "",
    gallery: [],
    verifiedAt: "",
    links: previewLinks,
    liked: false,
    forked: false,
    linkStatus: "unknown",
    moderationStatus: "approved",
  };

  return (
    <>
      {topError && <div className="alert bad" role="alert">{topError}</div>}
      {restored && !topError && (
        <div className="alert ok" role="status">
          {restored === "file" ? "ที่กรอกไว้ยังอยู่ครบ เหลือเลือกรูปหรือวิดีโออีกครั้ง" : "ที่กรอกไว้ยังอยู่ครบ ตรวจแล้วกดเผยแพร่ได้เลย"}
        </div>
      )}

      <form className="form pf" action={formAction} onSubmit={handleSubmit} noValidate>
        {mode === "edit" && slug && <input type="hidden" name="slug" value={slug} />}

        <div className="pf-head">
          <div className="pf-bar" aria-hidden="true">
            {STEPS.map((t, i) => <i key={t} className={i <= step ? "on" : undefined} />)}
          </div>
          <p>ขั้นที่ {step + 1} จาก {STEPS.length}</p>
          <h2 ref={headRef} tabIndex={-1}>{STEPS[step]}</h2>
        </div>

        <div className="pf-step" hidden={step !== 0}>
        <label className="field">
          <span className="field-label">ชื่อโปรเจค *</span>
          <input name="title" required maxLength={80} placeholder="เช่น ติวเตอร์ AI" value={title} onChange={(e) => setTitle(e.target.value)} />
          {clientErrors.title && <p className="field-error">{clientErrors.title}</p>}
        </label>

        <label className="field">
          <span className="field-label">ทำอะไรได้บ้าง * (1 บรรทัด)</span>
          <input
            name="tagline"
            required
            maxLength={160}
            placeholder="อัปไฟล์เรียน แล้วให้ AI ออกข้อสอบให้ทบทวน"
            value={tagline}
            onChange={(e) => setTagline(e.target.value)}
          />
          {clientErrors.tagline && <p className="field-error">{clientErrors.tagline}</p>}
        </label>

        <label className="field">
          <span className="field-label">แก้ปัญหาอะไร</span>
          <input
            name="problem"
            maxLength={400}
            placeholder="ช่วงสอบเพื่อนต้องเสียเงินซื้อแอปติว"
            value={problem}
            onChange={(e) => setProblem(e.target.value)}
          />
        </label>

        </div>
        <div className="pf-step" hidden={step !== 1}>
        <label className="field">
          <span className="field-label">รายละเอียด *</span>
          <textarea name="description" rows={5} maxLength={2000} aria-required="true" placeholder="เล่าเพิ่มเติม…" value={description} onChange={(e) => setDescription(e.target.value)} />
          <span className="field-note">บอกว่าช่วยใคร และใช้ยังไง</span>
          {clientErrors.description && <p className="field-error">{clientErrors.description}</p>}
        </label>

        <div className="field" role="group" aria-label="หมวดหมู่">
          <span className="field-label">หมวดหมู่</span>
          <div className="pf-chips">
            {shownCats.map((c) => (
              <button key={c} type="button" aria-pressed={catMode === "list" && category === c} onClick={() => { setCatMode("list"); setCategory(c); }}>{c}</button>
            ))}
            {!allCats && categories.length > shownCats.length && (
              <button type="button" onClick={() => setAllCats(true)}>ดูทั้งหมด</button>
            )}
            <button type="button" aria-pressed={catMode === "custom"} onClick={() => setCatMode("custom")}>+ หมวดใหม่</button>
          </div>
          {catMode === "custom" ? (
            <input name="category" maxLength={40} aria-label="ชื่อหมวดใหม่" placeholder="พิมพ์ชื่อหมวดใหม่" value={customCategory} onChange={(e) => setCustomCategory(e.target.value)} />
          ) : (
            <input type="hidden" name="category" value={category} />
          )}
        </div>

        <div className="field" role="radiogroup" aria-label="สถานะ">
          <span className="field-label">สถานะ</span>
          <div className="pf-seg">
            {([["live", "ใช้งานได้แล้ว"], ["building", "กำลังพัฒนา"], ["idea", "แนวคิด"]] as const).map(([v, l]) => (
              <label key={v}>
                <input type="radio" name="status" value={v} checked={status === v} onChange={() => setStatus(v)} />
                <span>{l}</span>
              </label>
            ))}
          </div>
        </div>

        </div>
        <div className="pf-step" hidden={step !== 2}>
        <label className="field">
          <span className="field-label">ภาพปก</span>
          <input className="pf-file" type="file" name="cover" accept="image/png,image/jpeg,image/webp,image/gif" onChange={onCoverChange} />
          <span className="pf-drop">
            {coverPreview || existingCoverUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={coverPreview || existingCoverUrl} alt="ภาพปกที่เลือก" />
            ) : (
              <>
                <b>แตะเพื่อเลือกภาพหน้าจอแอป</b>
                <small>PNG, JPG, WebP หรือ GIF ไม่เกิน 4 MB</small>
              </>
            )}
          </span>
        </label>

        <div className="field">
          <span className="field-label">ลิงก์ใช้งานจริง</span>
          <input name="liveUrl" type="text" inputMode="url" placeholder="https://… หรือ /demos/…" value={liveUrl} onChange={(e) => setLiveUrl(e.target.value)} />
          {clientErrors.liveUrl && <p className="field-error">{clientErrors.liveUrl}</p>}
        </div>

        <details className="pf-more" open={mode === "edit" || Boolean(clientErrors.videoUrl || clientErrors.repoUrl)}>
          <summary>เพิ่มเติม <small>วิดีโอ ลิงก์โค้ด เทคโนโลยี สีปก</small></summary>
          <label className="field">
            <span className="field-label">วิดีโอ (ไม่เกิน 12 MB)</span>
            <input type="file" name="video" accept="video/mp4,video/webm" />
          </label>

        <div className="field">
          <span className="field-label">หรือลิงก์วิดีโอ (YouTube / Loom)</span>
          <input name="videoUrl" type="text" inputMode="url" placeholder="https://youtube.com/watch?v=..." value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} />
          {clientErrors.videoUrl && <p className="field-error">{clientErrors.videoUrl}</p>}
        </div>

        <div className="field">
          <span className="field-label">ลิงก์โค้ด (ถ้ามี)</span>
          <input name="repoUrl" type="text" inputMode="url" placeholder="https://github.com/…" value={repoUrl} onChange={(e) => setRepoUrl(e.target.value)} />
          {clientErrors.repoUrl && <p className="field-error">{clientErrors.repoUrl}</p>}
        </div>

        <label className="field">
          <span className="field-label">เทคโนโลยี (คั่นด้วย comma)</span>
          <input name="tech" placeholder="Next.js, Supabase, Tailwind" value={tech} onChange={(e) => setTech(e.target.value)} />
        </label>

        <div className="field">
          <span className="field-label">สีภาพปก</span>
          <div className="grad-picker">
            {GRADIENTS.map((g) => (
              <label key={g.key} className="grad-opt">
                <input
                  type="radio"
                  name="gradient"
                  value={g.key}
                  checked={gradient === g.key}
                  onChange={() => setGradient(g.key)}
                />
                <span className={`grad-swatch ${g.key}`} aria-hidden="true" />
                <span className="grad-name">{g.label}</span>
              </label>
            ))}
          </div>
        </div>

        </details>
        </div>

        <div className="pf-step pf-review" hidden={step !== LAST}>
          <ProjectCard project={previewProject} preview />
          {mode === "create" && (
            <p>
              {currentUser
                ? "กดเผยแพร่แล้ว ทีมงานจะตรวจก่อน จากนั้นคนอื่นถึงจะเห็น"
                : "ขั้นสุดท้ายต้องเข้าสู่ระบบ จะได้รู้ว่าเป็นผลงานใคร ที่กรอกไว้ไม่หาย"}
            </p>
          )}
        </div>

        <div className="pf-nav">
          {step > 0 && (
            <button type="button" className="btn soft" onClick={() => goTo(step - 1)} disabled={uploading || isPending}>ย้อนกลับ</button>
          )}
          {step < LAST && (
            <button key="next" type={mode === "create" ? "submit" : "button"} className={`btn ${mode === "edit" ? "soft" : "primary"}`} onClick={mode === "create" ? undefined : next}>ถัดไป</button>
          )}
          {(step === LAST || mode === "edit") && (uploading || isPending ? (
            <button type="button" className="btn primary" disabled>
              {uploading ? "กำลังอัปโหลดไฟล์…" : "กำลังบันทึก…"}
            </button>
          ) : (
            <PendingSubmit key="send" pendingLabel="กำลังบันทึก…">
              {mode === "edit" ? "บันทึก" : currentUser ? "เผยแพร่โปรเจค" : "เข้าสู่ระบบแล้วเผยแพร่"}
            </PendingSubmit>
          ))}
        </div>
      </form>
    </>
  );
}
