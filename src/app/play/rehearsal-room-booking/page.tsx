import Link from "next/link";
import BackButton from "@/components/BackButton";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import {
  bookRoomAction,
  cancelBookingAction,
  payBookingAction,
  saveRoomAction,
} from "./actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "จองห้องซ้อม" };

type Room = { id: string; name: string; capacity: number; price: number; note: string | null };
type Booking = {
  id: string;
  room_id: string;
  user_id: string;
  band: string;
  hour: number;
  paid: number;
  price: number;
  username: string;
};

const HOURS = Array.from({ length: 12 }, (_, i) => 10 + i); // 10:00–21:00

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const shiftDay = (day: string, n: number) => {
  const d = new Date(day + "T00:00:00");
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export default async function BookingPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; band?: string }>;
}) {
  const me = await getCurrentUser();
  const { date = "", band = "" } = await searchParams;
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : todayStr();

  const rooms = await db.prepare("SELECT * FROM rr_rooms ORDER BY price DESC").all<Room>();

  const bookings = await db
    .prepare(
      `SELECT b.id, b.room_id, b.user_id, b.band, b.hour, b.paid, b.price, u.username
       FROM rr_bookings b JOIN users u ON u.id = b.user_id
       WHERE b.date = ?`,
    )
    .all<Booking>(validDate);

  const byRoom = new Map<string, Map<number, Booking>>();
  for (const b of bookings) {
    const map = byRoom.get(b.room_id) ?? new Map<number, Booking>();
    map.set(b.hour, b);
    byRoom.set(b.room_id, map);
  }

  const dayLabel = new Date(validDate + "T00:00:00").toLocaleDateString("th-TH", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <main className="narrow planner">
      <BackButton />

      <div className="planner-head">
        <div>
          <h1 className="page-title">จองห้องซ้อม</h1>
          <p className="page-sub">ดูว่าห้องไหนวงไหนมาใช้ เวลาไหน และราคาต่อวง</p>
        </div>
        <Link className="btn soft" href="/p/rehearsal-room-booking">
          ดูโปรเจค
        </Link>
      </div>

      {me && (
        <details className="rr-manage">
          <summary>⚙ จัดการห้องและราคา</summary>

          {rooms.map((room) => (
            <form className="rr-manage-row" action={saveRoomAction} key={room.id}>
              <input type="hidden" name="id" value={room.id} />
              <input name="name" defaultValue={room.name} aria-label="ชื่อห้อง" />
              <input name="capacity" type="number" min={1} max={100} defaultValue={room.capacity} aria-label="ความจุ" />
              <input name="price" type="number" min={0} max={99999} defaultValue={room.price} aria-label="ราคาต่อชั่วโมง" />
              <input name="note" defaultValue={room.note ?? ""} aria-label="อุปกรณ์ในห้อง" />
              <button className="btn soft" type="submit" name="intent" value="save">
                บันทึก
              </button>
              <button className="btn danger" type="submit" name="intent" value="delete">
                ลบ
              </button>
            </form>
          ))}

          <form className="rr-manage-row new" action={saveRoomAction}>
            <input name="name" placeholder="ชื่อห้องใหม่" required aria-label="ชื่อห้องใหม่" />
            <input name="capacity" type="number" min={1} max={100} defaultValue={4} aria-label="ความจุ" />
            <input name="price" type="number" min={0} max={99999} defaultValue={150} aria-label="ราคาต่อชั่วโมง" />
            <input name="note" placeholder="อุปกรณ์ในห้อง" aria-label="อุปกรณ์ในห้อง" />
            <button className="btn primary" type="submit" name="intent" value="save">
              เพิ่มห้อง
            </button>
          </form>
        </details>
      )}

      <form className="rr-toolbar" method="get">
        <label className="field">
          <span className="field-label">วันที่</span>
          <input type="date" name="date" defaultValue={validDate} />
        </label>
        <label className="field">
          <span className="field-label">ชื่อวงของคุณ</span>
          <input name="band" defaultValue={band} maxLength={40} placeholder="เช่น วงทดสอบ" />
        </label>
        <button className="btn" type="submit">
          ดูตาราง
        </button>
      </form>

      <div className="rr-days">
        <Link className="btn soft" href={`?date=${shiftDay(validDate, -1)}&band=${encodeURIComponent(band)}`}>
          ← วันก่อนหน้า
        </Link>
        <b>{dayLabel}</b>
        <Link className="btn soft" href={`?date=${shiftDay(validDate, 1)}&band=${encodeURIComponent(band)}`}>
          วันถัดไป →
        </Link>
      </div>

      {rooms.map((room) => {
        const occupied = byRoom.get(room.id) ?? new Map<number, Booking>();
        const booked = [...occupied.values()];
        return (
          <section className="rr-room" key={room.id}>
            <div className="rr-room-head">
              <div>
                <b>{room.name}</b>
                <span>
                  จุ {room.capacity} คน · {room.note}
                </span>
              </div>
              <div className="rr-price">
                {room.price} ฿ <small>/ ชั่วโมง / วง</small>
              </div>
            </div>
            <div className="rr-sum">
              วันนี้ {booked.length} วง · {booked.length} ชม. · รายได้ {booked.length * room.price} ฿
            </div>

            <div className="rr-slots">
              {HOURS.map((h) => {
                const b = occupied.get(h);
                if (b) {
                  const mine = me?.id === b.user_id;
                  return (
                    <div className={`rr-slot busy ${mine ? "mine" : ""}`} key={h}>
                      <b>
                        {String(h).padStart(2, "0")}:00 · {b.price || room.price} ฿
                      </b>
                      <span>
                        {b.band} · @{b.username}
                      </span>
                      {b.paid ? (
                        <em className="rr-paid">ชำระแล้ว</em>
                      ) : mine ? (
                        <div className="rr-slot-acts">
                          <form action={payBookingAction}>
                            <input type="hidden" name="id" value={b.id} />
                            <button type="submit">ชำระเงิน</button>
                          </form>
                          <form action={cancelBookingAction}>
                            <input type="hidden" name="id" value={b.id} />
                            <button type="submit">ยกเลิก</button>
                          </form>
                        </div>
                      ) : (
                        <em className="rr-unpaid">ยังไม่ชำระ</em>
                      )}
                    </div>
                  );
                }

                return (
                  <form className="rr-slot free" action={bookRoomAction} key={h}>
                    <input type="hidden" name="roomId" value={room.id} />
                    <input type="hidden" name="date" value={validDate} />
                    <input type="hidden" name="hour" value={h} />
                    <input type="hidden" name="band" value={band} />
                    <b>{String(h).padStart(2, "0")}:00</b>
                    <button type="submit" disabled={!me}>
                      ว่าง · จอง
                    </button>
                  </form>
                );
              })}
            </div>
          </section>
        );
      })}

      {!me && (
        <p className="empty">
          <Link href="/login?next=/play/rehearsal-room-booking">เข้าสู่ระบบ</Link> เพื่อจองห้อง
        </p>
      )}

      <p className="ai-note">ราคาคิดต่อชั่วโมงต่อวง · ยกเลิกได้เฉพาะการจองของคุณ</p>
    </main>
  );
}
