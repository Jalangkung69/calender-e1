'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function Home() {
  const [eventTitle, setEventTitle] = useState('');
  const router = useRouter();

  const handleCreateEvent = (e) => {
    e.preventDefault();
    const randomHash = Math.random().toString(36).substring(2, 7);
    const slug = eventTitle.trim()
      ? `${eventTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${randomHash}`
      : `event-${randomHash}`;

    router.push(`/event/${slug}`);
  };

  return (
    <main className="min-h-screen bg-gray-50 flex flex-col items-center justify-center p-4">
      <div className="max-w-md w-full bg-white p-8 rounded-2xl shadow-sm border border-gray-200 text-center space-y-6">
        <div className="space-y-2">
          <div className="w-12 h-12 bg-emerald-100 text-emerald-700 rounded-xl flex items-center justify-center mx-auto text-xl font-bold">
            📅
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Group Availability Finder</h1>
          <p className="text-gray-600 text-sm">
            Create an event link, share it with your team, and discover continuous overlapping free times automatically.
          </p>
        </div>

        <form onSubmit={handleCreateEvent} className="space-y-4">
          <input
            type="text"
            placeholder="Event Name (e.g. Study Group Sync)"
            value={eventTitle}
            onChange={(e) => setEventTitle(e.target.value)}
            className="w-full px-4 py-3 rounded-lg border text-sm text-gray-900 border-gray-300 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <button
            type="submit"
            className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg shadow-sm transition"
          >
            Create Event Link
          </button>
        </form>

        <div className="pt-2 text-xs text-gray-500">
          No signups required • Cloud synced • Minute-precision overlaps
        </div>
      </div>
    </main>
  );
}