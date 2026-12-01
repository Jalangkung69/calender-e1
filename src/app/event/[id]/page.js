'use client';
import { useState, useEffect, use } from 'react';

export const dynamic = 'force-dynamic';

function formatDuration(mins) {
  if (!mins || mins <= 0) return '0 mins';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} mins`;
  if (m === 0) return `${h} hr${h > 1 ? 's' : ''}`;
  return `${h} hr ${m} mins`;
}

function formatTitle(id) {
  if (!id) return 'Event Schedule';
  const parts = id.split('-');
  if (parts.length > 1 && parts[parts.length - 1].length === 5) {
    parts.pop();
  }
  return parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
}

function toMinutes(timeStr) {
  if (!timeStr) return 0;
  const [h, m] = timeStr.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function addOneHour(timeStr) {
  const [h, m] = timeStr.split(':').map(Number);
  const nextH = Math.min(23, (h || 0) + 1);
  return `${String(nextH).padStart(2, '0')}:${String(m || 0).padStart(2, '0')}`;
}

// Ranks exact start-to-end windows without slicing into 15-min chunks
function getBestTimeWindows(overlaps, totalParticipants) {
  if (!overlaps || overlaps.length === 0 || !totalParticipants) return [];

  const scoredWindows = overlaps.map((item) => {
    const startMins =
      typeof item.startMinutes === 'number' ? item.startMinutes : toMinutes(item.start);
    const endMins =
      typeof item.endMinutes === 'number' ? item.endMinutes : toMinutes(item.end);
    const durationMinutes = Math.max(0, endMins - startMins);
    const score = item.count * 10000 + durationMinutes;

    return {
      ...item,
      startMinutes: startMins,
      endMinutes: endMins,
      durationMinutes,
      score,
      isPerfect: item.count === totalParticipants,
    };
  });

  scoredWindows.sort((a, b) => b.score - a.score);
  return scoredWindows.slice(0, 3);
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const TIME_SLOTS = [
  '08:00', '09:00', '10:00', '11:00', '12:00',
  '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00'
];

export default function EventPage({ params }) {
  const resolvedParams = use(params);
  const eventId = resolvedParams.id;

  const [copied, setCopied] = useState(false);
  const [participantName, setParticipantName] = useState('');
  const [eventSummary, setEventSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savingEvent, setSavingEvent] = useState(false);

  // Click-to-create Event Popup state
  const [popupOpen, setPopupOpen] = useState(false);
  const [popupTitle, setPopupTitle] = useState('');
  const [popupUser, setPopupUser] = useState('');
  const [popupDay, setPopupDay] = useState('Mon');
  const [popupStart, setPopupStart] = useState('09:00');
  const [popupEnd, setPopupEnd] = useState('10:00');

  const fetchEventData = async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/event/${eventId}`);
      if (!res.ok) {
        const errorText = await res.text();
        console.error(`Server error (${res.status}):`, errorText);
        return;
      }
      const data = await res.json();
      setEventSummary(data);
    } catch (err) {
      console.error('Failed to fetch event data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEventData();
  }, [eventId]);

  const handleCopyLink = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const openSlotPopup = (targetDay, slotTime) => {
    setPopupDay(targetDay);
    setPopupStart(slotTime);
    setPopupEnd(addOneHour(slotTime));
    setPopupTitle('');
    setPopupUser(participantName);
    setPopupOpen(true);
  };

  const handleCreateEventFromPopup = async (e) => {
    e.preventDefault();
    if (popupStart >= popupEnd) {
      alert('End time must be later than start time.');
      return;
    }

    const cleanName = (popupUser || participantName).trim() || 'Guest';
    const cleanTitle = popupTitle.trim() || 'Available';
    setParticipantName(cleanName);

    const newInterval = {
      day: popupDay,
      start: popupStart,
      end: popupEnd,
      title: cleanTitle,
    };

    try {
      setSavingEvent(true);

      // Merge with existing intervals for this person if they already submitted
      const existingSub = eventSummary?.submissions?.find(
        (s) => s.name.toLowerCase() === cleanName.toLowerCase()
      );
      const mergedIntervals = [
        ...(existingSub?.intervals || []).map(({ day: d, start: s, end: en, title: t }) => ({
          day: d,
          start: s,
          end: en,
          ...(t ? { title: t } : {}),
        })),
        newInterval,
      ];

      const res = await fetch(`/api/event/${eventId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          intervals: mergedIntervals,
        }),
      });

      if (!res.ok) {
        const errorText = await res.text();
        alert(`Failed to save event: ${errorText}`);
        return;
      }

      setPopupOpen(false);
      await fetchEventData();
    } catch (err) {
      console.error('Error saving event:', err);
      alert('Something went wrong while saving.');
    } finally {
      setSavingEvent(false);
    }
  };

  const parseICSContent = async (icsText) => {
    const DAY_MAP = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const lines = icsText.split(/\r\n|\n|\r/);
    const parsedSlots = [];

    let inEvent = false;
    let dtStartRaw = '';
    let dtEndRaw = '';
    let summaryRaw = '';

    const parseDateStr = (raw) => {
      if (!raw) return null;
      const clean = raw.includes(':') ? raw.split(':')[1] : raw;
      const year = parseInt(clean.substring(0, 4));
      const month = parseInt(clean.substring(4, 6)) - 1;
      const dayNum = parseInt(clean.substring(6, 8));
      const hour = parseInt(clean.substring(9, 11) || '0');
      const min = parseInt(clean.substring(11, 13) || '0');
      return new Date(year, month, dayNum, hour, min);
    };

    lines.forEach((line) => {
      if (line.startsWith('BEGIN:VEVENT')) {
        inEvent = true;
        dtStartRaw = '';
        dtEndRaw = '';
        summaryRaw = '';
      } else if (line.startsWith('END:VEVENT')) {
        if (dtStartRaw && dtEndRaw) {
          const sDate = parseDateStr(dtStartRaw);
          const eDate = parseDateStr(dtEndRaw);
          if (sDate && eDate && !isNaN(sDate) && !isNaN(eDate)) {
            const dayName = DAY_MAP[sDate.getDay()];
            const sTime = sDate.toTimeString().substring(0, 5);
            const eTime = eDate.toTimeString().substring(0, 5);
            const title = summaryRaw ? summaryRaw.replace(/^SUMMARY:?/i, '').trim() : 'Calendar Event';
            if (sTime < eTime) {
              parsedSlots.push({ day: dayName, start: sTime, end: eTime, title });
            }
          }
        }
        inEvent = false;
      } else if (inEvent) {
        if (line.startsWith('DTSTART')) dtStartRaw = line;
        if (line.startsWith('DTEND')) dtEndRaw = line;
        if (line.startsWith('SUMMARY')) summaryRaw = line;
      }
    });

    if (parsedSlots.length === 0) {
      alert('No valid events found in that .ics file.');
      return;
    }

    const cleanName = participantName.trim() || 'Imported User';
    setParticipantName(cleanName);

    try {
      setSavingEvent(true);
      const res = await fetch(`/api/event/${eventId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: cleanName, intervals: parsedSlots }),
      });
      if (res.ok) {
        await fetchEventData();
      }
    } finally {
      setSavingEvent(false);
    }
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      parseICSContent(event.target.result);
    };
    reader.readAsText(file);
  };

  const getSlotAvailability = (targetDay, slotTime) => {
    if (!eventSummary?.submissions?.length) return { count: 0, users: [], titles: [] };

    const slotStart = toMinutes(slotTime);
    const slotEnd = slotStart + 60;
    const availableUsers = new Set();
    const matchingTitles = [];

    eventSummary.submissions.forEach((sub) => {
      sub.intervals.forEach((inv) => {
        if (inv.day === targetDay) {
          const startMin = toMinutes(inv.start);
          const endMin = toMinutes(inv.end);
          if (startMin < slotEnd && endMin > slotStart) {
            availableUsers.add(sub.name);
            if (inv.title) matchingTitles.push(inv.title);
          }
        }
      });
    });

    return {
      count: availableUsers.size,
      users: Array.from(availableUsers),
      titles: matchingTitles,
    };
  };

  const bestWindows = getBestTimeWindows(
    eventSummary?.overlaps,
    eventSummary?.totalParticipants
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#1F1F1F] overflow-x-hidden">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 bg-white border-b border-[#E0E3E7] px-3 sm:px-6 py-3">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#1A73E8] text-white font-bold text-xs flex items-center justify-center shrink-0">
              {new Date().getDate()}
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5F6368]">
                Calendar
              </div>
              <h1 className="text-sm sm:text-lg font-medium text-[#1F1F1F] truncate">
                {formatTitle(eventId)}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label className="px-3 py-1.5 rounded-full border border-[#DADCE0] bg-white hover:bg-[#F1F3F4] text-[#1F1F1F] font-medium text-xs cursor-pointer transition">
              Import .ics
              <input
                type="file"
                accept=".ics"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
            <button
              onClick={handleCopyLink}
              className="px-3 py-1.5 rounded-full bg-[#1A73E8] hover:bg-[#1765CC] text-white font-medium text-xs transition"
            >
              {copied ? 'Copied' : 'Share'}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-2.5 sm:px-6 py-4 sm:py-6 space-y-4 sm:space-y-6">
        {/* Best Free Time Banner */}
        {bestWindows.length > 0 && (
          <section className="bg-white border border-[#D2E3FC] rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#E8F0FE] text-[#1967D2] text-xs font-bold">
                  ★
                </span>
                <h2 className="text-sm sm:text-base font-medium text-[#1F1F1F]">
                  Best Free Time
                </h2>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-[#E8F0FE] text-[#1967D2] text-[11px] font-medium">
                {bestWindows[0].isPerfect
                  ? 'Everyone free'
                  : `${bestWindows[0].count}/${eventSummary.totalParticipants} free`}
              </span>
            </div>

            <div className="rounded-xl bg-[#F8FAFC] border border-[#E0E3E7] p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <div className="text-base sm:text-xl font-normal text-[#1F1F1F] tabular-nums">
                  {bestWindows[0].day} · {bestWindows[0].start} – {bestWindows[0].end}
                </div>
                <div className="text-xs text-[#5F6368] mt-0.5">
                  {formatDuration(bestWindows[0].durationMinutes)} · Free: {bestWindows[0].users.join(', ')}
                </div>
              </div>

              {bestWindows.length > 1 && (
                <div className="text-[11px] text-[#5F6368] sm:text-right tabular-nums">
                  <div className="font-medium text-[#1F1F1F]">Next best</div>
                  <div>
                    {bestWindows[1].day} · {bestWindows[1].start} – {bestWindows[1].end} ({bestWindows[1].count}/{eventSummary.totalParticipants})
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Clickable Calendar Grid */}
        <section className="bg-white border border-[#E0E3E7] rounded-2xl p-3 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E0E3E7]">
            <div>
              <h2 className="text-sm sm:text-base font-medium text-[#1F1F1F]">
                Weekly Schedule
              </h2>
              <p className="text-[11px] sm:text-xs text-[#5F6368]">
                Click any time cell to add an event.
              </p>
            </div>
            <span className="text-[11px] text-[#5F6368] bg-[#F1F3F4] px-2.5 py-1 rounded-full font-medium shrink-0">
              {eventSummary?.totalParticipants || 0} {eventSummary?.totalParticipants === 1 ? 'person' : 'people'}
            </span>
          </div>

          {loading ? (
            <div className="py-10 text-center text-xs text-[#5F6368]">
              Loading calendar...
            </div>
          ) : (
            <div className="w-full">
              <div className="grid grid-cols-[42px_repeat(7,minmax(0,1fr))] sm:grid-cols-[54px_repeat(7,minmax(0,1fr))] gap-1 pb-2 border-b border-[#E0E3E7] text-center">
                <div className="text-[10px] text-[#5F6368] self-end">Time</div>
                {DAYS.map((d) => (
                  <div
                    key={d}
                    className="text-[10px] sm:text-[11px] font-medium uppercase text-[#5F6368]"
                  >
                    {d}
                  </div>
                ))}
              </div>

              <div className="divide-y divide-[#F1F3F4]">
                {TIME_SLOTS.map((time) => (
                  <div
                    key={time}
                    className="grid grid-cols-[42px_repeat(7,minmax(0,1fr))] sm:grid-cols-[54px_repeat(7,minmax(0,1fr))] gap-1 py-1 items-center"
                  >
                    <div className="text-[9px] sm:text-[11px] text-[#5F6368] text-right pr-1 tabular-nums">
                      {time}
                    </div>
                    {DAYS.map((d) => {
                      const { count, users, titles } = getSlotAvailability(d, time);
                      const total = eventSummary?.totalParticipants || 0;
                      const ratio = total > 0 ? count / total : 0;

                      let cellStyle =
                        'bg-[#F8FAFC] hover:bg-[#E8F0FE] text-[#9AA0A6] border-[#F1F3F4]';
                      if (count > 0) {
                        if (ratio === 1) {
                          cellStyle =
                            'bg-[#1A73E8] hover:bg-[#1765CC] text-white font-semibold border-[#1A73E8]';
                        } else if (ratio >= 0.5) {
                          cellStyle =
                            'bg-[#8AB4F8] hover:bg-[#669DF6] text-[#174EA6] font-semibold border-[#8AB4F8]';
                        } else {
                          cellStyle =
                            'bg-[#D2E3FC] hover:bg-[#AECBFA] text-[#1967D2] font-medium border-[#D2E3FC]';
                        }
                      }

                      const label = titles.length > 0 ? titles[0] : `${count}/${total}`;

                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => openSlotPopup(d, time)}
                          title={
                            count > 0
                              ? `${d} ${time} · ${count}/${total} free (${users.join(', ')}) — Click to add event`
                              : `Click to add event on ${d} at ${time}`
                          }
                          className={`h-8 sm:h-9 rounded-md border text-[9px] sm:text-[11px] px-1 flex items-center justify-center truncate tabular-nums select-none transition cursor-pointer ${cellStyle}`}
                        >
                          {count > 0 ? label : '+'}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Exact Start-to-End Windows */}
        <section className="bg-white border border-[#E0E3E7] rounded-2xl p-4 sm:p-5 space-y-3">
          <div>
            <h2 className="text-sm sm:text-base font-medium text-[#1F1F1F]">
              Available Windows
            </h2>
            <p className="text-[11px] sm:text-xs text-[#5F6368]">
              Exact start and end times without 15-minute splitting.
            </p>
          </div>

          {loading ? (
            <p className="text-xs text-[#5F6368]">Loading windows...</p>
          ) : eventSummary?.overlaps?.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {eventSummary.overlaps.map((item, idx) => {
                const isFull = item.count === eventSummary.totalParticipants;

                return (
                  <div
                    key={idx}
                    className={`rounded-xl border p-3 flex items-start justify-between gap-2 ${
                      isFull
                        ? 'bg-[#E8F0FE]/60 border-[#AECBFA]'
                        : 'bg-[#F8FAFC] border-[#E0E3E7]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-medium text-[#1F1F1F] tabular-nums">
                        {item.day} · {item.start} – {item.end}
                      </div>
                      <div className="text-[11px] text-[#5F6368] mt-0.5 truncate">
                        Free: {item.users.join(', ')}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0 ${
                        isFull
                          ? 'bg-[#1A73E8] text-white'
                          : 'bg-white border border-[#DADCE0] text-[#5F6368]'
                      }`}
                    >
                      {item.count}/{eventSummary.totalParticipants}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl bg-[#F8FAFC] border border-[#E0E3E7] p-4 text-center text-xs text-[#5F6368]">
              No events yet. Click any slot on the calendar above to add one.
            </div>
          )}
        </section>
      </main>

      {/* Click-to-Create Event Popup */}
      {popupOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4"
          onClick={() => setPopupOpen(false)}
        >
          <form
            onSubmit={handleCreateEventFromPopup}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-2xl border border-[#E0E3E7] shadow-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#5F6368]">New Event</span>
              <button
                type="button"
                onClick={() => setPopupOpen(false)}
                className="w-7 h-7 rounded-full hover:bg-[#F1F3F4] text-[#5F6368] flex items-center justify-center text-base leading-none"
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <div className="space-y-3">
              <input
                type="text"
                autoFocus
                placeholder="Event name (e.g. Study session)"
                value={popupTitle}
                onChange={(e) => setPopupTitle(e.target.value)}
                className="w-full pb-2 border-b-2 border-[#1A73E8] bg-transparent text-base text-[#1F1F1F] placeholder:text-[#80868B] focus:outline-none"
              />

              <input
                type="text"
                placeholder="Your name (optional)"
                value={popupUser}
                onChange={(e) => setPopupUser(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#DADCE0] bg-white text-xs text-[#1F1F1F] placeholder:text-[#80868B] focus:outline-none focus:border-[#1A73E8]"
              />
            </div>

            <div className="rounded-xl bg-[#F8FAFC] border border-[#E0E3E7] p-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[#5F6368] mb-1">
                    Day
                  </label>
                  <select
                    value={popupDay}
                    onChange={(e) => setPopupDay(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-[#DADCE0] bg-white text-xs text-[#1F1F1F] focus:outline-none focus:border-[#1A73E8]"
                  >
                    {DAYS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#5F6368] mb-1">
                    Start
                  </label>
                  <input
                    type="time"
                    value={popupStart}
                    onChange={(e) => setPopupStart(e.target.value)}
                    className="w-full px-2 py-2 rounded-lg border border-[#DADCE0] bg-white text-xs text-[#1F1F1F] focus:outline-none focus:border-[#1A73E8]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#5F6368] mb-1">
                    End
                  </label>
                  <input
                    type="time"
                    value={popupEnd}
                    onChange={(e) => setPopupEnd(e.target.value)}
                    className="w-full px-2 py-2 rounded-lg border border-[#DADCE0] bg-white text-xs text-[#1F1F1F] focus:outline-none focus:border-[#1A73E8]"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPopupOpen(false)}
                className="px-4 py-2 rounded-full text-xs font-medium text-[#1F1F1F] hover:bg-[#F1F3F4] transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEvent}
                className="px-5 py-2 rounded-full bg-[#1A73E8] hover:bg-[#1765CC] text-white text-xs font-medium transition disabled:opacity-50"
              >
                {savingEvent ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
