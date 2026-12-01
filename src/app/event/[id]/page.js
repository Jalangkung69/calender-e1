'use client';
import { useState, useEffect, use } from 'react';

export const dynamic = 'force-dynamic';

function formatDuration(mins) {
  if (!mins) return '0 mins';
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

function getBestTimeWindows(overlaps, totalParticipants) {
  if (!overlaps || overlaps.length === 0 || !totalParticipants) return [];

  const scoredWindows = overlaps.map((item) => {
    const durationMinutes = item.endMinutes - item.startMinutes;
    const score = item.count * 10000 + durationMinutes;

    return {
      ...item,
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
  const [name, setName] = useState('');
  const [day, setDay] = useState('Mon');
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('11:00');
  const [userIntervals, setUserIntervals] = useState([]);
  const [eventSummary, setEventSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [dragActive, setDragActive] = useState(false);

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

  const handleAddWindow = () => {
    if (start >= end) {
      alert('Start time must be earlier than end time.');
      return;
    }
    setUserIntervals([...userIntervals, { day, start, end }]);
  };

  const handleRemoveWindow = (index) => {
    setUserIntervals(userIntervals.filter((_, i) => i !== index));
  };

  const applyPreset = (presetType) => {
    let newSlots = [];
    if (presetType === 'workday') {
      newSlots = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((d) => ({
        day: d,
        start: '09:00',
        end: '17:00',
      }));
    } else if (presetType === 'evenings') {
      newSlots = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((d) => ({
        day: d,
        start: '17:00',
        end: '21:00',
      }));
    } else if (presetType === 'weekend') {
      newSlots = ['Sat', 'Sun'].map((d) => ({
        day: d,
        start: '10:00',
        end: '16:00',
      }));
    }

    const existingKeys = new Set(userIntervals.map((i) => `${i.day}-${i.start}-${i.end}`));
    const filtered = newSlots.filter((i) => !existingKeys.has(`${i.day}-${i.start}-${i.end}`));
    setUserIntervals([...userIntervals, ...filtered]);
  };

  const parseICSContent = (icsText) => {
    const DAY_MAP = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const lines = icsText.split(/\r\n|\n|\r/);
    const parsedSlots = [];

    let inEvent = false;
    let dtStartRaw = '';
    let dtEndRaw = '';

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
      } else if (line.startsWith('END:VEVENT')) {
        if (dtStartRaw && dtEndRaw) {
          const sDate = parseDateStr(dtStartRaw);
          const eDate = parseDateStr(dtEndRaw);

          if (sDate && eDate && !isNaN(sDate) && !isNaN(eDate)) {
            const dayName = DAY_MAP[sDate.getDay()];
            const sTime = sDate.toTimeString().substring(0, 5);
            const eTime = eDate.toTimeString().substring(0, 5);
            if (sTime < eTime) {
              parsedSlots.push({ day: dayName, start: sTime, end: eTime });
            }
          }
        }
        inEvent = false;
      } else if (inEvent) {
        if (line.startsWith('DTSTART')) dtStartRaw = line;
        if (line.startsWith('DTEND')) dtEndRaw = line;
      }
    });

    if (parsedSlots.length === 0) {
      alert('No valid events found in this .ics file.');
      return;
    }

    const existingKeys = new Set(userIntervals.map((i) => `${i.day}-${i.start}-${i.end}`));
    const uniqueSlots = parsedSlots.filter((i) => !existingKeys.has(`${i.day}-${i.start}-${i.end}`));

    setUserIntervals((prev) => [...prev, ...uniqueSlots]);
    alert(`Imported ${uniqueSlots.length} schedule windows from calendar file.`);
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

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.name.endsWith('.ics')) {
      const reader = new FileReader();
      reader.onload = (event) => {
        parseICSContent(event.target.result);
      };
      reader.readAsText(file);
    } else {
      alert('Please upload a valid .ics calendar file.');
    }
  };

  const handleSave = async () => {
    if (!name.trim()) {
      alert('Please enter your name.');
      return;
    }
    if (userIntervals.length === 0) {
      alert('Please add at least one available time window.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await fetch(`/api/event/${eventId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, intervals: userIntervals }),
      });

      if (!res.ok) {
        const errorText = await res.text();
        alert(`Error saving schedule: ${errorText}`);
        return;
      }

      setUserIntervals([]);
      await fetchEventData();
      alert('Schedule saved.');
    } catch (err) {
      console.error('Failed to submit schedule:', err);
      alert('An error occurred while saving.');
    } finally {
      setSubmitting(false);
    }
  };

  const getSlotAvailability = (targetDay, slotTime) => {
    if (!eventSummary?.submissions?.length) return { count: 0, users: [] };

    const slotMinutes = parseInt(slotTime.split(':')[0]) * 60;
    const availableUsers = new Set();

    eventSummary.submissions.forEach((sub) => {
      sub.intervals.forEach((inv) => {
        if (inv.day === targetDay) {
          const startMin = parseInt(inv.start.split(':')[0]) * 60 + parseInt(inv.start.split(':')[1]);
          const endMin = parseInt(inv.end.split(':')[0]) * 60 + parseInt(inv.end.split(':')[1]);
          if (slotMinutes >= startMin && slotMinutes < endMin) {
            availableUsers.add(sub.name);
          }
        }
      });
    });

    return { count: availableUsers.size, users: Array.from(availableUsers) };
  };

  const bestWindows = getBestTimeWindows(eventSummary?.overlaps, eventSummary?.totalParticipants);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#1F1F1F] overflow-x-hidden">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 bg-white border-b border-[#E0E3E7] px-3 sm:px-6 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#1A73E8] text-white font-bold text-xs flex items-center justify-center shrink-0 shadow-2xs">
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

          <button
            onClick={handleCopyLink}
            className="px-3 py-1.5 rounded-full border border-[#DADCE0] bg-white hover:bg-[#F1F3F4] text-[#1A73E8] font-medium text-xs transition shrink-0"
          >
            {copied ? 'Copied' : 'Share link'}
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-2.5 sm:px-6 py-4 sm:py-6 space-y-4 sm:space-y-6">
        {/* Best Free Time Card */}
        {bestWindows.length > 0 && (
          <section className="bg-white border border-[#D2E3FC] rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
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
              <div className="space-y-1">
                <div className="text-base sm:text-xl font-normal text-[#1F1F1F]">
                  {bestWindows[0].day} · {bestWindows[0].start} – {bestWindows[0].end}
                </div>
                <div className="text-xs text-[#5F6368]">
                  {formatDuration(bestWindows[0].durationMinutes)} · Free: {bestWindows[0].users.join(', ')}
                </div>
              </div>

              {bestWindows.length > 1 && (
                <div className="text-[11px] text-[#5F6368] sm:text-right">
                  <div className="font-medium text-[#1F1F1F]">Runner-up</div>
                  <div>
                    {bestWindows[1].day} {bestWindows[1].start}–{bestWindows[1].end} ({bestWindows[1].count}/{eventSummary.totalParticipants})
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Main Workspace: Calendar Grid + Availability Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
          {/* Left / Main: Calendar Week Grid */}
          <section className="lg:col-span-8 bg-white border border-[#E0E3E7] rounded-2xl p-3 sm:p-5 shadow-2xs space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E0E3E7]">
              <div>
                <h2 className="text-sm sm:text-base font-medium text-[#1F1F1F]">
                  Weekly Availability
                </h2>
                <p className="text-[11px] sm:text-xs text-[#5F6368]">
                  Deeper blue means more people are free.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] text-[#5F6368] bg-[#F1F3F4] px-2.5 py-1 rounded-full font-medium">
                  {eventSummary?.totalParticipants || 0} {eventSummary?.totalParticipants === 1 ? 'person' : 'people'}
                </span>
              </div>
            </div>

            {loading ? (
              <div className="py-10 text-center text-xs text-[#5F6368]">
                Loading calendar grid...
              </div>
            ) : (
              <div className="w-full">
                {/* Day Headers */}
                <div className="grid grid-cols-[42px_repeat(7,minmax(0,1fr))] sm:grid-cols-[54px_repeat(7,minmax(0,1fr))] gap-1 pb-2 border-b border-[#E0E3E7] text-center">
                  <div className="text-[10px] text-[#5F6368] self-end">GMT</div>
                  {DAYS.map((d) => (
                    <div key={d} className="flex flex-col items-center">
                      <span className="text-[10px] sm:text-[11px] font-medium uppercase text-[#5F6368]">
                        {d}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Hour Rows */}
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
                        const { count, users } = getSlotAvailability(d, time);
                        const total = eventSummary?.totalParticipants || 0;
                        const ratio = total > 0 ? count / total : 0;

                        let cellStyle = 'bg-[#F8FAFC] text-[#9AA0A6] border-[#F1F3F4]';
                        if (count > 0) {
                          if (ratio === 1) {
                            cellStyle = 'bg-[#1A73E8] text-white font-semibold border-[#1A73E8]';
                          } else if (ratio >= 0.5) {
                            cellStyle = 'bg-[#8AB4F8] text-[#174EA6] font-semibold border-[#8AB4F8]';
                          } else {
                            cellStyle = 'bg-[#D2E3FC] text-[#1967D2] font-medium border-[#D2E3FC]';
                          }
                        }

                        return (
                          <div
                            key={d}
                            title={
                              count > 0
                                ? `${d} ${time} · ${count}/${total} free: ${users.join(', ')}`
                                : `${d} ${time} · No one marked free`
                            }
                            className={`h-7 sm:h-8 rounded-md border text-[9px] sm:text-[11px] flex items-center justify-center tabular-nums select-none transition ${cellStyle}`}
                          >
                            {count > 0 ? `${count}/${total}` : '·'}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Right Sidebar: Add Availability */}
          <section className="lg:col-span-4 bg-white border border-[#E0E3E7] rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
            <div>
              <h2 className="text-sm sm:text-base font-medium text-[#1F1F1F]">
                Add your availability
              </h2>
              <p className="text-xs text-[#5F6368] mt-0.5">
                Pick times manually, use a preset, or upload an .ics file.
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#5F6368] mb-1">
                Your name
              </label>
              <input
                type="text"
                placeholder="e.g. Alice"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#DADCE0] bg-white text-xs sm:text-sm text-[#1F1F1F] placeholder:text-[#80868B] focus:outline-none focus:border-[#1A73E8] focus:ring-2 focus:ring-[#1A73E8]/20"
              />
            </div>

            {/* Quick Presets */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-[#5F6368]">Quick presets</div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => applyPreset('workday')}
                  className="px-2.5 py-1 rounded-full bg-[#F1F3F4] hover:bg-[#E8EAED] text-[#1F1F1F] text-[11px] font-medium transition"
                >
                  Mon–Fri 9–5
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('evenings')}
                  className="px-2.5 py-1 rounded-full bg-[#F1F3F4] hover:bg-[#E8EAED] text-[#1F1F1F] text-[11px] font-medium transition"
                >
                  Mon–Fri 5–9
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('weekend')}
                  className="px-2.5 py-1 rounded-full bg-[#F1F3F4] hover:bg-[#E8EAED] text-[#1F1F1F] text-[11px] font-medium transition"
                >
                  Sat–Sun 10–4
                </button>
              </div>
            </div>

            {/* Manual Time Slot */}
            <div className="rounded-xl bg-[#F8FAFC] border border-[#E0E3E7] p-3 space-y-2.5">
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-medium text-[#5F6368] mb-1">Day</label>
                  <select
                    value={day}
                    onChange={(e) => setDay(e.target.value)}
                    className="w-full px-2 py-1.5 rounded-lg border border-[#DADCE0] bg-white text-xs text-[#1F1F1F] focus:outline-none focus:border-[#1A73E8]"
                  >
                    {DAYS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-medium text-[#5F6368] mb-1">Start</label>
                  <input
                    type="time"
                    value={start}
                    onChange={(e) => setStart(e.target.value)}
                    className="w-full px-1.5 py-1.5 rounded-lg border border-[#DADCE0] bg-white text-xs text-[#1F1F1F] focus:outline-none focus:border-[#1A73E8]"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-medium text-[#5F6368] mb-1">End</label>
                  <input
                    type="time"
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                    className="w-full px-1.5 py-1.5 rounded-lg border border-[#DADCE0] bg-white text-xs text-[#1F1F1F] focus:outline-none focus:border-[#1A73E8]"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={handleAddWindow}
                className="w-full py-1.5 rounded-lg border border-[#DADCE0] bg-white hover:bg-[#F1F3F4] text-[#1A73E8] font-medium text-xs transition"
              >
                + Add time block
              </button>
            </div>

            {/* .ics Import */}
            <div
              onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              className={`rounded-xl border border-dashed p-3 text-center transition ${
                dragActive
                  ? 'border-[#1A73E8] bg-[#E8F0FE]'
                  : 'border-[#DADCE0] bg-[#F8FAFC]'
              }`}
            >
              <p className="text-[11px] font-medium text-[#1F1F1F]">
                Import .ics calendar file
              </p>
              <p className="text-[10px] text-[#5F6368] mt-0.5">
                Drop file here or{' '}
                <label className="text-[#1A73E8] font-medium underline cursor-pointer">
                  choose file
                  <input
                    type="file"
                    accept=".ics"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              </p>
            </div>

            {/* Pending Slots */}
            {userIntervals.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-[#1F1F1F]">
                    Added blocks ({userIntervals.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setUserIntervals([])}
                    className="text-[#5F6368] hover:text-[#1F1F1F]"
                  >
                    Clear
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                  {userIntervals.map((item, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#E8F0FE] text-[#1967D2] text-[11px] font-medium"
                    >
                      {item.day} {item.start}–{item.end}
                      <button
                        type="button"
                        onClick={() => handleRemoveWindow(idx)}
                        className="hover:text-[#174EA6] font-bold"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleSave}
              disabled={submitting}
              className="w-full py-2.5 rounded-full bg-[#1A73E8] hover:bg-[#1765CC] text-white font-medium text-xs sm:text-sm transition disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save availability'}
            </button>
          </section>
        </div>

        {/* Continuous Overlap Windows */}
        <section className="bg-white border border-[#E0E3E7] rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
          <div>
            <h2 className="text-sm sm:text-base font-medium text-[#1F1F1F]">
              Overlapping Windows
            </h2>
            <p className="text-[11px] sm:text-xs text-[#5F6368]">
              Continuous shared blocks across everyone who responded.
            </p>
          </div>

          {loading ? (
            <p className="text-xs text-[#5F6368]">Calculating overlaps...</p>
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
                      <div className="text-xs sm:text-sm font-medium text-[#1F1F1F]">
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
              No responses yet. Add availability above to see overlapping times.
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
