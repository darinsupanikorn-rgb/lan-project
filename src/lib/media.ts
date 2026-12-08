export type VideoEmbed =
  | { kind: "youtube"; src: string }
  | { kind: "file"; src: string }
  | { kind: "link"; src: string }
  | null;

export function parseVideo(url: string): VideoEmbed {
  const u = url.trim();
  if (!u) return null;

  if (/^\/uploads\//.test(u) || /\.(mp4|webm)(\?|$)/i.test(u)) {
    return { kind: "file", src: u };
  }

  const yt = u.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/);
  if (yt) return { kind: "youtube", src: `https://www.youtube.com/embed/${yt[1]}` };

  return { kind: "link", src: u };
}
