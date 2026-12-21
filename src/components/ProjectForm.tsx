"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import {
  createMediaUploadAction,
  createProjectAction,
  updateProjectAction,
  type ProjectFormState,
  type ProjectFormValues,
} from "@/app/actions";
import PendingSubmit from "@/components/PendingSubmit";
import ProjectCard from "@/components/ProjectCard";
import { hasIllegalGuaranteeClaim, isValidProjectUrl } from "@/lib/links";
import type { ProjectView } from "@/lib/queries";

const ERRORS: Record<string, string> = {
  cover: "ภาพปกไม่ผ่าน — ต้องเป็น PNG/JPG/WebP/GIF และไม่เกิน 4 MB",
  video: "วิดีโอไม่ผ่าน — ต้องเป็น MP4/WebM และไม่เกิน 12 MB",
  missing: "กรอกชื่อโปรเจคและคำอธิบายสั้นให้ครบ",
  desc: "กรุณาเขียนรายละเอียดโปรเจค",
  url: "ลิงก์ไม่ถูกต้อง — ใช้ลิงก์สาธารณะ (http/https) หรือ path ในเว็บที่เริ่มด้วย / เท่านั้น ลิงก์ localhost และ IP ส่วนตัวใช้ไม่ได้",
  claim: "ข้อความนี้อ้างการรับประกันทางกฎหมายไม่ได้ — กรุณาแก้ไขถ้อยคำแล้วลองอีกครั้ง",
  upload: "อัปโหลดไฟล์ไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง",
  slow: "ขออัปโหลดถี่เกินไป — รอสักครู่แล้วลองใหม่",
};

const CLIENT_COMPRESS_MAX_DIM = 1600;
const CLIENT_COMPRESS_THRESHOLD = 160 * 1024; // 160 KB

/**
 * ย่อและบีบอัดรูปบนเบราว์เซอร์เป็น WebP ก่อนอัปโหลดตรงขึ้น Storage
 * ลดไฟล์ภาพ 3–4 MB เหลือ ~80–150 KB อัปโหลดไวขึ้นมากและไม่ทิ้งไฟล์ดิบขนาดใหญ่ค้างใน Storage
 */
async function compressImageBeforeUpload(file: File): Promise<File> {
  if (
    file.type === "image/gif" ||
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size <= CLIENT_COMPRESS_THRESHOLD ||
    typeof window === "undefined" ||
    typeof createImageBitmap !== "function"
  ) {
    return file;
  }
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, CLIENT_COMPRESS_MAX_DIM / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * scale));
    const h = Math.max(1, Math.round(bmp.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bmp.close();
      return file;
    }
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.84),
    );
    if (!blob || blob.size >= file.size) return file;
    const baseName = file.name.replace(/\.[^.]+$/, "") || "cover";
    return new File([blob], `${baseName}.webp`, { type: "image/webp" });
  } catch {
    return file;
  }
}

/**
 * อัปไฟล์ตรงจากเบราว์เซอร์ขึ้น Storage (ไม่ผ่าน Vercel Function ที่จำกัด 4.5 MB)
 * คืนชื่อไฟล์ที่เซิร์ฟเวอร์ออกให้ · "fallback" = ไม่มี Storage ให้ส่งไฟล์ไปกับฟอร์มแบบเดิม · หรือรหัส error
 */
async function uploadDirect(file: File, kind: "image" | "video"): Promise<{ name?: string; fallback?: boolean; error?: string }> {
  const prepared = kind === "image" ? await compressImageBeforeUpload(file) : file;
  const ticket = await createMediaUploadAction(kind, prepared.type, prepared.size);
  if (!ticket.ok) return ticket.error === "unconfigured" ? { fallback: true } : { error: ticket.error };
  try {
    const res = await fetch(ticket.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": prepared.type, "x-upsert": "false" },
      body: prepared,
    });
    if (!res.ok) return { error: "upload" };
    return { name: ticket.name };
  } catch {
    return { error: "upload" };
  }
}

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
  currentUser: ProjectFormUser;
}) {
  const action = mode === "edit" ? updateProjectAction : createProjectAction;
  const [state, formAction, isPending] = useActionState<ProjectFormState, FormData>(action, null);
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);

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
  const finalCategory = catMode === "custom" ? customCategory : category;

  const [coverPreview, setCoverPreview] = useState("");
  const coverUrlRef = useRef<string>("");

  // คืนค่าที่กรอกไว้จาก server (state.values) กลับลงช่องต่าง ๆ โดยไม่แตะไฟล์
  // (render-phase adjustment ตามแบบ React สำหรับค่าที่เปลี่ยนจาก action state)
  const [syncedValues, setSyncedValues] = useState<ProjectFormValues | undefined>(undefined);
  if (state?.values && state.values !== syncedValues) {
    const v = state.values;
    setSyncedValues(v);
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

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    const errs: Record<string, string> = {};
    if (!description.trim()) errs.description = ERRORS.desc;
    if (liveUrl && !isValidProjectUrl(liveUrl)) errs.liveUrl = ERRORS.url;
    if (repoUrl && !isValidProjectUrl(repoUrl)) errs.repoUrl = ERRORS.url;
    if (videoUrl && !isValidProjectUrl(videoUrl)) errs.videoUrl = ERRORS.url;
    if (hasIllegalGuaranteeClaim(title, tagline, description, problem, finalCategory)) {
      errs.claim = ERRORS.claim;
    }
    if (Object.keys(errs).length > 0) {
      e.preventDefault();
      setClientErrors(errs);
      return;
    }
    setClientErrors({});

    // มีไฟล์แนบ → อัปตรงขึ้น Storage ก่อน แล้วค่อยส่งฟอร์มพร้อมชื่อไฟล์ (ไม่ส่งตัวไฟล์ผ่านเซิร์ฟเวอร์)
    const form = e.currentTarget;
    const data = new FormData(form);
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
            setClientErrors({ claim: ERRORS[result.error === "slow" ? "slow" : result.error === "upload" ? "upload" : field] });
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
      ...currentUser,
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

      <form className="form" action={formAction} onSubmit={handleSubmit} noValidate>
        {mode === "edit" && slug && <input type="hidden" name="slug" value={slug} />}

        <label className="field">
          <span className="field-label">ชื่อโปรเจค *</span>
          <input name="title" required maxLength={80} placeholder="เช่น ติวเตอร์ AI" value={title} onChange={(e) => setTitle(e.target.value)} />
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

        <label className="field">
          <span className="field-label">รายละเอียด</span>
          <textarea name="description" rows={5} maxLength={2000} aria-required="true" placeholder="เล่าเพิ่มเติม…" value={description} onChange={(e) => setDescription(e.target.value)} />
          <span className="field-note">จำเป็น — บอกว่าโปรเจคทำอะไร ช่วยใคร และใช้ยังไง</span>
          {clientErrors.description && <p className="field-error">{clientErrors.description}</p>}
        </label>

        <div className="field-row">
          <div className="field">
            <span className="field-label">หมวดหมู่</span>
            <select
              value={catMode === "custom" ? "__custom__" : category}
              onChange={(e) => {
                if (e.target.value === "__custom__") setCatMode("custom");
                else {
                  setCatMode("list");
                  setCategory(e.target.value);
                }
              }}
            >
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
              <option value="__custom__">อื่น ๆ (พิมพ์หมวดใหม่)</option>
            </select>
            {catMode === "custom" ? (
              <input
                name="category"
                maxLength={40}
                placeholder="พิมพ์ชื่อหมวดใหม่"
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
              />
            ) : (
              <input type="hidden" name="category" value={category} />
            )}
          </div>

          <label className="field">
            <span className="field-label">สถานะ</span>
            <select name="status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="live">ใช้งานได้แล้ว</option>
              <option value="building">กำลังพัฒนา</option>
              <option value="idea">แนวคิด</option>
            </select>
          </label>
        </div>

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

        <div className="field-row">
          <label className="field">
            <span className="field-label">ภาพปก (≤ 4 MB)</span>
            <input type="file" name="cover" accept="image/png,image/jpeg,image/webp,image/gif" onChange={onCoverChange} />
          </label>
          <label className="field">
            <span className="field-label">วิดีโอ (≤ 12 MB)</span>
            <input type="file" name="video" accept="video/mp4,video/webm" />
          </label>
        </div>

        <div className="field">
          <span className="field-label">หรือลิงก์วิดีโอ (YouTube / Loom)</span>
          <input name="videoUrl" type="text" inputMode="url" placeholder="https://youtube.com/watch?v=..." value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} />
          {clientErrors.videoUrl && <p className="field-error">{clientErrors.videoUrl}</p>}
        </div>

        <div className="field">
          <span className="field-label">ลิงก์ใช้งานจริง</span>
          <input name="liveUrl" type="text" inputMode="url" placeholder="https://… หรือ /demos/…" value={liveUrl} onChange={(e) => setLiveUrl(e.target.value)} />
          {clientErrors.liveUrl && <p className="field-error">{clientErrors.liveUrl}</p>}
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

        {uploading || isPending ? (
          <button type="button" className="btn primary" disabled>
            {uploading ? "กำลังอัปโหลดไฟล์…" : "กำลังบันทึก…"}
          </button>
        ) : (
          <PendingSubmit pendingLabel="กำลังบันทึก…">
            {mode === "edit" ? "บันทึกการแก้ไข" : "เผยแพร่โปรเจค"}
          </PendingSubmit>
        )}
      </form>

      <section className="project-preview" aria-label="ตัวอย่างการแสดงผล">
        <h3>ตัวอย่างที่จะแสดง</h3>
        <div style={{ maxWidth: 360 }}>
          <ProjectCard project={previewProject} />
        </div>
      </section>
    </>
  );
}
