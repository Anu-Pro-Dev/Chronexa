"use client";
import React, { useCallback, useEffect, useState } from "react";
import { getMyTodayTransactions } from "@/src/lib/apiHandler";
import { usePunch } from "@/src/providers/PunchProvider";

interface PunchPoint {
  id: number;
  time: string;
  hhmm: string;
  type?: "IN" | "OUT";
}

interface TodayTransactions {
  date: string;
  hasTransaction: boolean;
  firstIn: PunchPoint | null;
  lastOut: PunchPoint | null;
  last: PunchPoint | null;
}

const REFRESH_MS = 60 * 1000;

// Times come from the API exactly as stored (UAE wall-clock), so they are shown
// as-is. Only the fallback calendar date is computed, pinned to the UAE zone.
const TodayPunchBadge: React.FC = () => {
  const { isPunchedIn, punchInTime } = usePunch();
  const [today, setToday] = useState<TodayTransactions | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await getMyTodayTransactions();
      if (res?.data) setToday(res.data as TodayTransactions);
    } catch {
      // Keep the last good value; the login-time punch state is the fallback below
    }
  }, []);

  useEffect(() => {
    load();
    const interval = setInterval(load, REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", load);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", load);
    };
  }, [load]);

  const checkIn = today ? today.firstIn?.hhmm : isPunchedIn ? punchInTime : null;
  const checkOut =
    today?.last?.type === "OUT" ? today.lastOut?.hhmm ?? today.last.hhmm : null;

  const dateBase = today?.date ? new Date(`${today.date}T00:00:00Z`) : new Date();
  const zone = today?.date ? "UTC" : "Asia/Dubai";
  const day = dateBase.toLocaleDateString("en-US", { day: "numeric", timeZone: zone });
  const monthYear = dateBase.toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: zone,
  });

  return (
    <div className="bg-white/15 backdrop-blur-sm rounded-xl px-4 py-3 text-center border border-white/20 min-w-[90px]">
      {checkIn ? (
        <>
          <p className="text-[10px] font-semibold uppercase tracking-wider opacity-80">Check In</p>
          <p className="text-xl font-bold mt-0.5">{checkIn}</p>
          {checkOut && (
            <>
              <p className="text-[10px] font-semibold uppercase tracking-wider opacity-80 mt-1.5">Check Out</p>
              <p className="text-sm font-bold">{checkOut}</p>
            </>
          )}
        </>
      ) : (
        <>
          <p className="text-2xl font-bold">{day}</p>
          <p className="text-[10px] font-semibold uppercase tracking-wider opacity-80">{monthYear}</p>
        </>
      )}
    </div>
  );
};

export default TodayPunchBadge;
