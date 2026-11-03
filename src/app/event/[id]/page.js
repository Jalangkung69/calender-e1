'use client';
import { useState, useEffect, use } from 'react';

export const dynamic = 'force-dynamic';

function formatDuration(mins) {
  if (!mins) return '0 mins';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} mins`;
  if (m === 0) return `${h} hrs`;
  return `${h} hrs ${m} mins`;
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
    alert(`Successfully imported ${uniqueSlots.length} schedule windows from calendar file!`);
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
      alert('Schedule saved successfully!');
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
    <main className="min-h-screen bg-gray-50 px-3 py-4 sm:p-8 max-w-5xl mx-auto space-y-5">
      {/* Event Header */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-gray-200 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight">
            {formatTitle(eventId)}
          </h1>
          <p className="text-xs sm:text-sm text-gray-500 mt-1">
            Share this link with group members to collect schedule availability.
          </p>
        </div>
        <button
          onClick={handleCopyLink}
          className="w-full sm:w-auto px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-900 font-semibold text-xs rounded-xl transition border border-gray-300 flex items-center justify-center gap-2 shrink-0"
        >
          {copied ? '✓ Link Copied!' : '📋 Copy Link'}
        </button>
      </div>

      {/* Recommended Best Window Banner */}
      {bestWindows.length > 0 && (
        <div className="bg-emerald-700 text-white p-5 sm:p-6 rounded-2xl shadow-sm space-y-3">
          <div className="flex items-center gap-2">
            <span className="text-xl">🏆</span>
            <h2 className="font-bold text-base sm:text-lg">Top Recommended Meeting Slot</h2>
          </div>

          <div className="bg-white/10 backdrop-blur-md p-4 rounded-xl border border-white/20 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-emerald-200 font-bold">
                #1 Match ({bestWindows[0].count}/{eventSummary.totalParticipants} Available)
              </div>
              <div className="text-lg sm:text-xl font-extrabold text-white mt-0.5">
                {bestWindows[0].day}: {bestWindows[0].start} — {bestWindows[0].end}
              </div>
              <div className="text-xs text-emerald-100 mt-1">
                Duration: {formatDuration(bestWindows[0].durationMinutes)} • Free: {bestWindows[0].users.join(', ')}
              </div>
            </div>
            <span className="px-3 py-1 bg-white text-emerald-950 font-bold text-xs rounded-full shadow-xs shrink-0 self-start sm:self-auto">
              {bestWindows[0].isPerfect ? '100% Group Match' : 'Best Available'}
            </span>
          </div>
        </div>
      )}

      {/* 1. Enter Availability Form */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-gray-200 space-y-5">
        <h2 className="font-bold text-base sm:text-lg text-gray-900">1. Enter Your Availability</h2>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Your Name</label>
            <input
              type="text"
              placeholder="e.g. Alice"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full sm:w-72 px-3.5 py-2.5 border border-gray-300 rounded-xl text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {/* Quick Presets */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-gray-700">⚡ Quick Schedule Presets</label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => applyPreset('workday')}
                className="px-3 py-2 bg-gray-50 hover:bg-gray-100 text-gray-800 text-xs font-medium rounded-lg border border-gray-300 transition"
              >
                + Workdays (Mon–Fri 9–5)
              </button>
              <button
                type="button"
                onClick={() => applyPreset('evenings')}
                className="px-3 py-2 bg-gray-50 hover:bg-gray-100 text-gray-800 text-xs font-medium rounded-lg border border-gray-300 transition"
              >
                + Evenings (Mon–Fri 5–9)
              </button>
              <button
                type="button"
                onClick={() => applyPreset('weekend')}
                className="px-3 py-2 bg-gray-50 hover:bg-gray-100 text-gray-800 text-xs font-medium rounded-lg border border-gray-300 transition"
              >
                + Weekend (Sat–Sun 10–4)
              </button>
            </div>
          </div>

          {/* .ics Drag & Drop Import Zone */}
          <div
            onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`border-2 border-dashed rounded-xl p-4 sm:p-5 text-center transition ${
              dragActive ? 'border-emerald-500 bg-emerald-50' : 'border-gray-300 bg-gray-50'
            }`}
          >
            <div className="space-y-1 max-w-full overflow-hidden">
              <div className="text-xl">📁</div>
              <p className="text-xs font-bold text-gray-800">
                Import from Google / Apple / Outlook Calendar
              </p>
              <p className="text-[11px] text-gray-500 break-words leading-relaxed px-2">
                Drag & drop your exported <code className="bg-gray-200 px-1 py-0.5 rounded text-[10px]">.ics</code> file or{' '}
                <label className="text-emerald-700 font-bold underline cursor-pointer hover:text-emerald-800 inline-block">
                  browse files
                  <input
                    type="file"
                    accept=".ics"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              </p>
            </div>
          </div>

          {/* Manual Input Controls */}
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-end gap-3 pt-1">
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-xs font-semibold text-gray-700 mb-1">Day</label>
              <select
                value={day}
                onChange={(e) => setDay(e.target.value)}
                className="w-full sm:w-auto px-3 py-2 border border-gray-300 rounded-xl text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {DAYS.map((d) => (
                  <option key={d} value={d} className="text-gray-900">{d}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Start Time</label>
              <input
                type="time"
                value={start}
                onChange={(e) => setStart(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">End Time</label>
              <input
                type="time"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <button
              onClick={handleAddWindow}
              className="col-span-2 sm:col-span-1 w-full sm:w-auto px-4 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold text-sm rounded-xl border border-emerald-300 transition mt-1 sm:mt-0"
            >
              + Add Custom Window
            </button>
          </div>
        </div>

        {/* Selected Windows List */}
        {userIntervals.length > 0 && (
          <div className="pt-3 border-t border-gray-200 space-y-2">
            <div className="flex justify-between items-center">
              <p className="text-xs font-semibold text-gray-700">
                Your Selected Windows ({userIntervals.length}):
              </p>
              <button
                type="button"
                onClick={() => setUserIntervals([])}
                className="text-xs text-red-600 hover:underline font-medium"
              >
                Clear all
              </button>
            </div>
            <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto">
              {userIntervals.map((item, idx) => (
                <div key={idx} className="bg-emerald-50 border border-emerald-300 px-3 py-1.5 rounded-lg text-xs flex items-center gap-2">
                  <span className="font-bold text-emerald-950">{item.day}: {item.start} — {item.end}</span>
                  <button onClick={() => handleRemoveWindow(idx)} className="text-red-600 hover:text-red-800 font-bold ml-1">
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <button
          onClick={handleSave}
          disabled={submitting}
          className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm rounded-xl shadow-xs transition disabled:opacity-50"
        >
          {submitting ? 'Saving...' : 'Submit Schedule'}
        </button>
      </div>

      {/* 2. Visual Availability Heatmap */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-gray-200 space-y-4">
        <div className="flex justify-between items-center">
          <div>
            <h2 className="font-bold text-base sm:text-lg text-gray-900">2. Visual Availability Heatmap</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Darker green indicates more group members available simultaneously.
            </p>
          </div>
          {eventSummary?.totalParticipants > 0 && (
            <div className="text-xs text-gray-700 bg-gray-100 border border-gray-200 px-2.5 py-1 rounded-lg font-semibold shrink-0">
              Total: {eventSummary.totalParticipants}
            </div>
          )}
        </div>

        {loading ? (
          <p className="text-gray-500 text-sm italic">Building heatmap grid...</p>
        ) : (
          <div className="overflow-x-auto pb-2">
            <div className="min-w-[550px]">
              <div className="grid grid-cols-8 gap-1 mb-1 text-center font-bold text-xs text-gray-700 border-b pb-2">
                <div>Time</div>
                {DAYS.map((d) => <div key={d}>{d}</div>)}
              </div>

              {TIME_SLOTS.map((time) => (
                <div key={time} className="grid grid-cols-8 gap-1 mb-1 items-center">
                  <div className="text-[11px] font-semibold text-gray-500 text-center">{time}</div>
                  {DAYS.map((d) => {
                    const { count, users } = getSlotAvailability(d, time);
                    const total = eventSummary?.totalParticipants || 0;
                    const ratio = total > 0 ? count / total : 0;

                    let bgClass = 'bg-gray-100 border-gray-200 text-gray-400';
                    if (count > 0) {
                      if (ratio === 1) bgClass = 'bg-emerald-600 border-emerald-700 text-white font-bold';
                      else if (ratio >= 0.5) bgClass = 'bg-emerald-400 border-emerald-500 text-emerald-950 font-bold';
                      else bgClass = 'bg-emerald-200 border-emerald-300 text-emerald-900 font-semibold';
                    }

                    return (
                      <div
                        key={d}
                        title={count > 0 ? `${count}/${total} free: ${users.join(', ')}` : 'No one free'}
                        className={`h-8 rounded-lg border text-xs flex items-center justify-center transition cursor-pointer ${bgClass}`}
                      >
                        {count > 0 ? `${count}/${total}` : '-'}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 3. Continuous Best Windows */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-gray-200 space-y-4">
        <div>
          <h2 className="font-bold text-base sm:text-lg text-gray-900">3. Continuous Best Windows</h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Exact merged continuous free windows calculated from database entries.
          </p>
        </div>

        {loading ? (
          <p className="text-gray-500 text-sm italic">Calculating continuous overlaps...</p>
        ) : eventSummary?.overlaps?.length > 0 ? (
          <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
            {eventSummary.overlaps.map((item, idx) => {
              const ratio = item.count / eventSummary.totalParticipants;
              const isFull = ratio === 1;

              return (
                <div
                  key={idx}
                  className={`p-3.5 rounded-xl border flex justify-between items-center transition ${
                    isFull
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                      : 'bg-gray-50 border-gray-200 text-gray-900'
                  }`}
                >
                  <div>
                    <span className={`font-bold text-sm ${isFull ? 'text-emerald-950' : 'text-gray-900'}`}>
                      {item.day}: {item.start} — {item.end}
                    </span>
                    <p className={`text-xs mt-1 ${isFull ? 'text-emerald-800' : 'text-gray-700'}`}>
                      <span className="font-medium">Free:</span> {item.users.join(', ')}
                    </p>
                  </div>
                  <span className={`text-xs font-bold px-2.5 py-1 rounded-lg border shadow-2xs shrink-0 ${
                    isFull
                      ? 'bg-white border-emerald-300 text-emerald-800'
                      : 'bg-white border-gray-200 text-gray-800'
                  }`}>
                    {item.count}/{eventSummary.totalParticipants} free
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-4 bg-gray-50 border border-gray-200 rounded-xl text-center text-sm text-gray-700">
            No submissions yet. Add your availability above to calculate continuous group overlaps!
          </div>
        )}
      </div>
    </main>
  );
}
