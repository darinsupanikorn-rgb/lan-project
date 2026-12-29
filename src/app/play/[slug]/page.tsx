import Link from "@/components/Link";
import { notFound } from "next/navigation";
import BackButton from "@/components/BackButton";
import PlayPing from "@/components/PlayPing";
import BuffaloRpg from "@/components/games/BuffaloRpg";
import CellExplorer from "@/components/games/CellExplorer";
import EscapeRoom from "@/components/games/EscapeRoom";
import GuitarFretboard from "@/components/games/GuitarFretboard";
import LieDetector from "@/components/games/LieDetector";
import MiniRestaurant from "@/components/games/MiniRestaurant";
import MockExam from "@/components/games/MockExam";
import PeriodicTable from "@/components/games/PeriodicTable";
import ScienceLab from "@/components/games/ScienceLab";
import SnakeSimulator from "@/components/games/SnakeSimulator";
import WhatIf from "@/components/games/WhatIf";
import MathBattle from "@/components/games/MathBattle";
import MysteryBox from "@/components/games/MysteryBox";
import { PLAYABLES } from "@/lib/playables";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const g = PLAYABLES[slug];
  return { title: g ? `${g.title} — เล่นเกม` : "ไม่พบเกม" };
}

export default async function PlayPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const g = PLAYABLES[slug];

  if (!g) notFound();

  return (
    <main className="narrow play-page">
      <BackButton />
      <PlayPing slug={slug} />

      <nav className="crumbs">
        <Link href="/">หน้าแรก</Link>
        <span className="sep">›</span>
        <Link href={`/p/${slug}`}>{g.title}</Link>
        <span className="sep">›</span>
        <span className="cur">เล่น</span>
      </nav>

      <div className="play-head">
        <div>
          <h1 className="page-title">{g.title}</h1>
          <p className="page-sub">{g.blurb}</p>
        </div>
        <Link className="btn soft" href={`/p/${slug}`}>
          ดูรายละเอียดโปรเจค
        </Link>
      </div>

      {slug === "math-battle" && <MathBattle />}
      {slug === "mystery-box-challenge" && <MysteryBox />}
      {slug === "math-escape-room" && <EscapeRoom />}
      {slug === "lie-detector-quiz" && <LieDetector />}
      {slug === "science-lab" && <ScienceLab />}
      {slug === "what-if-scenario" && <WhatIf />}
      {slug === "mini-restaurant" && <MiniRestaurant />}
      {slug === "guitar-fretboard-notes" && <GuitarFretboard />}
      {slug === "periodic-table-3d" && <PeriodicTable />}
      {slug === "cell-3d-explorer" && <CellExplorer />}
      {slug === "buffalo-monster-rpg" && <BuffaloRpg />}
      {slug === "snake-simulator" && <SnakeSimulator />}
      {slug === "mock-exam-generator" && <MockExam />}
    </main>
  );
}
