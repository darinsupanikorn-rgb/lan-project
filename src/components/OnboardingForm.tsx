"use client";

import { useRef, useState, useTransition } from "react";
import { saveOnboardingAction } from "@/app/actions";
import { AUDIENCES, INTERESTS, STUDY_LEVELS, WORK_STYLES } from "@/lib/interests";
import type { OnboardingView } from "@/lib/queries";

const STEPS = ["อายุ", "คุณเป็นใคร", "ความสนใจ"];

/** แปลงเลขไทย ๐–๙ เป็น 0–9 (คีย์บอร์ดไทยพิมพ์เลขไทยได้) แล้วเก็บเฉพาะตัวเลข */
function digitsOnly(value: string): string {
  return value
    .replace(/[๐-๙]/g, (d) => String("๐๑๒๓๔๕๖๗๘๙".indexOf(d)))
    .replace(/[^0-9]/g, "")
    .slice(0, 3);
}

export default function OnboardingForm({ initial }: { initial: OnboardingView | null }) {
  const [step, setStep] = useState(0);
  const [age, setAge] = useState(initial?.age ? String(initial.age) : "");
  const [ageTouched, setAgeTouched] = useState(false);
  const [audience, setAudience] = useState(initial?.audience ?? "");
  const [studyLevel, setStudyLevel] = useState(initial?.studyLevel ?? "");
  const [interests, setInterests] = useState<string[]>(initial?.interests ?? []);
  const [style, setStyle] = useState<string[]>(initial?.workStyle ?? []);

  const ageNum = Number(age);
  const ageOk = age.trim() !== "" && Number.isFinite(ageNum) && ageNum >= 1 && ageNum <= 120;
  const whoOk = audience !== "" && (audience !== "student" || studyLevel !== "");

  function toggle(list: string[], set: (v: string[]) => void, value: string) {
    set(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  }

  function advance() {
    if (step === 0 && !ageOk) return;
    if (step === 1 && !whoOk) return;
    if (step < STEPS.length - 1) setStep((s) => s + 1);
  }

  /* กด Enter = ไปขั้นถัดไป (ไม่ใช่กด "ข้ามไปก่อน") */
  function onFormKeyDown(e: React.KeyboardEvent<HTMLFormElement>) {
    const tag = (e.target as HTMLElement).tagName;
    if (e.key !== "Enter" || tag === "TEXTAREA" || tag === "BUTTON") return;
    e.preventDefault();
    // Enter ตอนข้อมูลยังไม่ครบ: บอกเหตุผล ไม่ปล่อยให้เงียบเหมือนปุ่มกดไม่ติด
    if (step === 0 && !ageOk) {
      setAgeTouched(true);
      return;
    }
    if (step === 1 && !whoOk) return;
    advance();
  }

  // เรียก server action โดยตรงผ่าน transition (แพทเทิร์นเดียวกับ CommentForm)
  // — ไม่พึ่ง native form submit / requestSubmit ที่ค้างได้บนบางสภาพแวดล้อม
  const formRef = useRef<HTMLFormElement>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function submitViaAction() {
    if (!formRef.current || submitting) return;
    const fd = new FormData(formRef.current);
    setSubmitting(true);
    setSubmitError(null);
    startTransition(async () => {
      try {
        await saveOnboardingAction(fd);
      } catch (err) {
        const digest = (err as { digest?: string })?.digest ?? "";
        if (typeof digest === "string" && digest.includes("NEXT_REDIRECT")) throw err;
        setSubmitting(false);
        setSubmitError("บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง");
      }
    });
  }

  return (
    <form
      ref={formRef}
      className="onb"
      onKeyDown={onFormKeyDown}
      onSubmit={(e) => e.preventDefault()}
    >
      <div className="onb-progress" aria-hidden="true">
        <span style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
      </div>
      <div className="onb-step-label">
        ขั้นที่ {step + 1} จาก {STEPS.length} · {STEPS[step]}
      </div>

      {/* ---------- 1. อายุ ---------- */}
      <section className="onb-sec" hidden={step !== 0}>
        <h2>คุณอายุเท่าไหร่?</h2>
        <p className="onb-note">
          อายุเท่าไหร่ก็เข้าใช้ Lan Project ได้ ไม่จำกัดอายุ — เราใช้ข้อมูลนี้เพื่อแนะนำ
          เนื้อหาและเกมให้เหมาะกับคุณเท่านั้น
        </p>

        <label className="onb-age-field">
          <input
            name="age"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            maxLength={3}
            value={age}
            onChange={(e) => setAge(digitsOnly(e.target.value))}
            onBlur={() => setAgeTouched(true)}
            placeholder="เช่น 16"
            className="onb-age"
            aria-label="อายุ"
            aria-invalid={ageTouched && !ageOk}
            aria-describedby="onb-age-error"
          />
          <span>ปี</span>
        </label>
        {(ageTouched || age !== "") && !ageOk && (
          <p id="onb-age-error" className="onb-error" role="alert">
            กรุณากรอกอายุเป็นตัวเลข 1–120 ปี (หรือกด “ข้ามไปก่อน”)
          </p>
        )}
      </section>

      {/* ---------- 2. คุณเป็นใคร ---------- */}
      <section className="onb-sec" hidden={step !== 1}>
        <h2>ตอนนี้คุณเป็นใคร?</h2>
        <p className="onb-note">เลือกได้เลย เพื่อให้เราส่งโปรเจคที่ตรงกับคุณมากขึ้น</p>

        <div className="onb-list">
          {AUDIENCES.map((a) => (
            <label key={a.key} className={`onb-opt ${audience === a.key ? "on" : ""}`}>
              <input
                type="radio"
                name="audience"
                value={a.key}
                checked={audience === a.key}
                onChange={() => setAudience(a.key)}
              />
              <span className="onb-radio" aria-hidden="true" />
              <span className="onb-opt-text">
                <b>{a.label}</b>
                <span>{a.note}</span>
              </span>
            </label>
          ))}
        </div>

        {audience === "student" && (
          <div className="onb-sub">
            <span className="onb-mini-label">เรียนระดับไหน</span>
            <div className="onb-seg">
              {STUDY_LEVELS.map((l) => (
                <label key={l.key} className={`onb-seg-item ${studyLevel === l.key ? "on" : ""}`}>
                  <input
                    type="radio"
                    name="studyLevel"
                    value={l.key}
                    checked={studyLevel === l.key}
                    onChange={() => setStudyLevel(l.key)}
                  />
                  <span>{l.label}</span>
                </label>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* ---------- 3. ความสนใจ ---------- */}
      <section className="onb-sec" hidden={step !== 2}>
        <h2>สนใจอะไรบ้าง?</h2>
        <p className="onb-note">เลือกได้หลายอย่าง เราจะเอาความสนใจนี้ไปจัดฟีดหน้าแรกให้</p>

        <div className="onb-chips-head">
          <span className="onb-mini-label">
            เลือกได้หลายอย่าง{interests.length ? ` · เลือกแล้ว ${interests.length}` : ""}
          </span>
          {interests.length > 0 && (
            <button className="onb-clear" type="button" onClick={() => setInterests([])}>
              ล้างที่เลือก
            </button>
          )}
        </div>

        <div className="onb-chips">
          {INTERESTS.map((it) => (
            <label key={it.key} className={`onb-chip ${interests.includes(it.key) ? "on" : ""}`}>
              <input
                type="checkbox"
                name="interests"
                value={it.key}
                checked={interests.includes(it.key)}
                onChange={() => toggle(interests, setInterests, it.key)}
              />
              {interests.includes(it.key) && (
                <span className="onb-tick" aria-hidden="true">
                  ✓
                </span>
              )}
              {it.label}
            </label>
          ))}
        </div>

        <h3 className="onb-subtitle">
          สไตล์การทำงานของคุณ
          {style.length ? ` · เลือกแล้ว ${style.length}` : " (เลือกได้หลายอย่าง)"}
        </h3>
        <div className="onb-chips">
          {WORK_STYLES.map((w) => (
            <label key={w} className={`onb-chip ${style.includes(w) ? "on" : ""}`}>
              <input
                type="checkbox"
                name="style"
                value={w}
                checked={style.includes(w)}
                onChange={() => toggle(style, setStyle, w)}
              />
              {w}
            </label>
          ))}
        </div>
      </section>

      <div className="onb-actions">
        {step > 0 && (
          <button className="btn" type="button" onClick={() => setStep((s) => s - 1)}>
            ย้อนกลับ
          </button>
        )}

        <button className="onb-skip" type="button" onClick={submitViaAction} disabled={submitting}>
          ข้ามไปก่อน
        </button>

        {step < STEPS.length - 1 ? (
          <button
            className="btn primary"
            type="button"
            disabled={submitting || (step === 0 ? !ageOk : !whoOk)}
            onClick={advance}
          >
            ถัดไป
          </button>
        ) : (
          <button
            className="btn primary"
            type="button"
            onClick={submitViaAction}
            disabled={submitting}
          >
            {submitting ? "กำลังบันทึก…" : "เริ่มใช้งาน"}
          </button>
        )}
      </div>

      {submitError && (
        <p className="alert bad" role="alert">
          {submitError}
        </p>
      )}
    </form>
  );
}
