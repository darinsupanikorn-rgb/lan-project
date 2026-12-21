import type { CSSProperties } from "react";
import { sizedMediaUrl } from "@/lib/media";
import type { UserView } from "@/lib/queries";

type AvatarUser = Pick<UserView, "initial" | "avatar" | "avatarUrl">;

/**
 * อวตารผู้ใช้: ถ้ามีรูปที่อัปโหลดไว้ใช้รูป ไม่งั้นใช้สีไล่ + อักษรย่อ
 */
export default function Avatar({
  user,
  className = "av",
  style,
}: {
  user: AvatarUser;
  className?: string;
  style?: CSSProperties;
}) {
  const vars = {
    "--av-a": user.avatar[0],
    "--av-b": user.avatar[1],
    ...style,
  } as CSSProperties;

  return (
    <span className={className} style={vars}>
      {user.avatarUrl ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          className="av-img"
          src={sizedMediaUrl(user.avatarUrl, 96)}
          alt=""
          loading="lazy"
          decoding="async"
        />
      ) : (
        user.initial
      )}
    </span>
  );
}
