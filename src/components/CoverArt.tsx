/**
 * CoverArt — ภาพปก "จำลองหน้าจอแอป" ที่วาดด้วย CSS
 * ใช้แทน emoji เพื่อให้ดูเป็น product จริงมากกว่า
 */

function hashSeed(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) % 9973;
  return h;
}

export default function CoverArt({ seed }: { seed: string }) {
  const h = hashSeed(seed);
  const v = ((h % 3) + 1) as 1 | 2 | 3;
  const hue = h % 360;
  const sideItems = 3 + (h % 3);
  const listItems = 4 + (h % 3);
  const bars = 5 + (h % 3);

  return (
    <div
      className="cover-art"
      style={{ "--art-h": hue } as React.CSSProperties}
      aria-hidden="true"
    >
      <div className={`art-win art-v${v}`}>
        <div className="art-bar">
          <i />
          <i />
          <i />
        </div>

        {v === 1 && (
          <div className="art-body">
            <div className="art-side">
              {Array.from({ length: sideItems }).map((_, i) => (
                <b key={i} />
              ))}
            </div>
            <div className="art-main">
              <div className="art-row">
                <span />
                <span />
                <span />
              </div>
              <div className="art-block" />
            </div>
          </div>
        )}

        {v === 2 && (
          <div className="art-body col">
            {Array.from({ length: listItems }).map((_, i) => (
              <div className="art-item" key={i} />
            ))}
          </div>
        )}

        {v === 3 && (
          <div className="art-body col">
            <div className="art-bars">
              {Array.from({ length: bars }).map((_, i) => (
                <i key={i} />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
