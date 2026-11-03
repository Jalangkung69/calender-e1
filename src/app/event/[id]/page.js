'use client';
import { useState, useEffect, use } from 'react';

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

  return (
    <main className="min-h-screen bg-gray-50 p-4 md:p-8 max-w-5xl mx-auto space-y-6">
      <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-200 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900 capitalize">
            {eventId.replace(/-/g, ' ')}
          </h1>
          <p className="text-xs text-gray-600 mt-1">
            Share this unique link with group members to collect availability.
          </p>
        </div>
        <button
          onClick={handleCopyLink}
          className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-900 font-semibold text-xs rounded-lg transition border border-gray-300 flex items-center gap-2 shrink-0"
        >
          {copied ? '✓ Link Copied!' : '📋 Copy Link'}
        </button>
      </div>

      <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-200 space-y-4">
        <h2 className="font-bold text-lg text-gray-900">1. Enter Your Availability</h2>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Your Name</label>
            <input
              type="text"
              placeholder="e.g. Alice"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full sm:w-64 px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="flex flex-wrap items-end gap-3 pt-2">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Day</label>
              <select
                value={day}
                onChange={(e) => setDay(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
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
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">End Time</label>
              <input
                type="time"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <button
              onClick={handleAddWindow}
              className="px-4 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold text-sm rounded-lg border border-emerald-300 transition"
            >
              + Add Custom Time Window
            </button>
          </div>
        </div>

        {userIntervals.length > 0 && (
          <div className="pt-3 border-t border-gray-200 space-y-2">
            <p className="text-xs font-semibold text-gray-700">Your Selected Windows:</p>
            <div className="flex flex-wrap gap-2">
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
          className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg shadow-sm transition disabled:opacity-50"
        >
          {submitting ? 'Saving...' : 'Submit Schedule'}
        </button>
      </div>

      <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-200 space-y-4">
        <div className="flex justify-between items-center">
          <div>
            <h2 className="font-bold text-lg text-gray-900">2. Visual Availability Heatmap</h2>
            <p className="text-xs text-gray-600 mt-0.5">
              Darker green indicates more group members available simultaneously.
            </p>
          </div>
          {eventSummary?.totalParticipants > 0 && (
            <div className="text-xs text-gray-700 bg-gray-100 border border-gray-200 px-3 py-1 rounded-md font-semibold">
              Total Responses: {eventSummary.totalParticipants}
            </div>
          )}
        </div>

        {loading ? (
          <p className="text-gray-500 text-sm italic">Building heatmap grid...</p>
        ) : (
          <div className="overflow-x-auto pb-2">
            <div className="min-w-[600px]">
              <div className="grid grid-cols-8 gap-1 mb-1 text-center font-bold text-xs text-gray-700 border-b pb-2">
                <div>Time</div>
                {DAYS.map((d) => <div key={d}>{d}</div>)}
              </div>

              {TIME_SLOTS.map((time) => (
                <div key={time} className="grid grid-cols-8 gap-1 mb-1 items-center">
                  <div className="text-[11px] font-semibold text-gray-600 text-center">{time}</div>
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
                        className={`h-8 rounded border text-xs flex items-center justify-center transition cursor-pointer ${bgClass}`}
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

      <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-200 space-y-4">
        <div>
          <h2 className="font-bold text-lg text-gray-900">3. Continuous Best Windows</h2>
          <p className="text-xs text-gray-600 mt-0.5">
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
                  className={`p-3.5 rounded-lg border flex justify-between items-center transition ${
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
                  <span className={`text-xs font-bold px-2.5 py-1 rounded-md border shadow-2xs shrink-0 ${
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
          <div className="p-4 bg-gray-50 border border-gray-200 rounded-lg text-center text-sm text-gray-700">
            No submissions yet. Add your custom start and end times above to calculate continuous group overlaps!
          </div>
        )}
      </div>
    </main>
  );
}