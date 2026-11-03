import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

function timeToMinutes(t) {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

function minutesToTime(m) {
  const hh = String(Math.floor(m / 60)).padStart(2, '0');
  const mm = String(m % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function calculateOverlaps(submissions) {
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const rawOverlaps = [];

  DAYS.forEach((day) => {
    const events = [];
    submissions.forEach((sub) => {
      (sub.intervals || []).forEach((inv) => {
        if (inv.day === day) {
          const s = timeToMinutes(inv.start);
          const e = timeToMinutes(inv.end);
          if (s < e) {
            events.push({ time: s, type: 'start', user: sub.name });
            events.push({ time: e, type: 'end', user: sub.name });
          }
        }
      });
    });

    if (events.length === 0) return;

    events.sort((a, b) => {
      if (a.time !== b.time) return a.time - b.time;
      return a.type === 'end' ? -1 : 1;
    });

    const activeUsers = new Set();
    let lastTime = null;

    events.forEach((ev) => {
      if (lastTime !== null && ev.time > lastTime && activeUsers.size >= 1) {
        const userList = Array.from(activeUsers).sort();
        rawOverlaps.push({
          day,
          startMinutes: lastTime,
          endMinutes: ev.time,
          start: minutesToTime(lastTime),
          end: minutesToTime(ev.time),
          users: userList,
          count: userList.length,
        });
      }
      if (ev.type === 'start') activeUsers.add(ev.user);
      else activeUsers.delete(ev.user);
      lastTime = ev.time;
    });
  });

  const merged = [];
  rawOverlaps.forEach((item) => {
    if (merged.length > 0) {
      const last = merged[merged.length - 1];
      if (
        last.day === item.day &&
        last.endMinutes === item.startMinutes &&
        last.users.join(',') === item.users.join(',')
      ) {
        last.endMinutes = item.endMinutes;
        last.end = item.end;
        return;
      }
    }
    merged.push(item);
  });

  return merged;
}

export async function GET(request, { params }) {
  const { id: eventId } = await params;

  const { data: submissions, error } = await supabase
    .from('submissions')
    .select('*')
    .eq('event_id', eventId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const overlaps = calculateOverlaps(submissions || []);
  return NextResponse.json({
    eventId,
    totalParticipants: submissions?.length || 0,
    submissions: submissions || [],
    overlaps,
  });
}

export async function POST(request, { params }) {
  const { id: eventId } = await params;
  const { name, intervals } = await request.json();

  if (!name || !intervals || !Array.isArray(intervals)) {
    return NextResponse.json({ error: 'Invalid input payload' }, { status: 400 });
  }

  await supabase.from('events').upsert({ id: eventId }, { onConflict: 'id' });

  const { data, error } = await supabase
    .from('submissions')
    .insert({ event_id: eventId, name, intervals })
    .select();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, data });
}