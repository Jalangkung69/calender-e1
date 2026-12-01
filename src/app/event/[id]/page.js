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
  if (!timeStr) return -1;
  const cleaned = String(timeStr).trim();
  const ampmMatch = cleaned.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i);
  if (ampmMatch) {
    let h = parseInt(ampmMatch[1], 10);
    const m = parseInt(ampmMatch[2] || '0', 10);
    const period = ampmMatch[3].toLowerCase();
    if (period === 'pm' && h !== 12) h += 12;
    if (period === 'am' && h === 12) h = 0;
    return h * 60 + m;
  }
  const hmMatch = cleaned.match(/^(\d{1,2}):(\d{2})$/);
  if (hmMatch) {
    return parseInt(hmMatch[1], 10) * 60 + parseInt(hmMatch[2], 10);
  }
  const hOnly = cleaned.match(/^(\d{1,2})$/);
  if (hOnly) {
    return parseInt(hOnly[1], 10) * 60;
  }
  return -1;
}

function minutesToHHMM(totalMins) {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMins));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function normalizeDay(rawDay) {
  if (!rawDay) return null;
  const d = String(rawDay).trim().toLowerCase();
  if (d.startsWith('mon') || d === 'sen' || d === 'senin') return 'Mon';
  if (d.startsWith('tue') || d === 'sel' || d === 'selasa') return 'Tue';
  if (d.startsWith('wed') || d === 'rab' || d === 'rabu') return 'Wed';
  if (d.startsWith('thu') || d === 'kam' || d === 'kamis') return 'Thu';
  if (d.startsWith('fri') || d === 'jum' || d === 'jumat') return 'Fri';
  if (d.startsWith('sat') || d === 'sab' || d === 'sabtu') return 'Sat';
  if (d.startsWith('sun') || d === 'min' || d === 'minggu') return 'Sun';
  return null;
}

function addOneHour(timeStr) {
  const base = toMinutes(timeStr);
  return minutesToHHMM((base >= 0 ? base : 9 * 60) + 60);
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
  const [dragActive, setDragActive] = useState(false);
  const [importStatus, setImportStatus] = useState('');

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

  // Saves grouped submissions per person so multi-person spreadsheets work seamlessly
  const submitGroupedEntries = async (entriesByPerson) => {
    const currentSubmissions = eventSummary?.submissions || [];

    for (const [personLabel, newSlots] of Object.entries(entriesByPerson)) {
      if (!newSlots || newSlots.length === 0) continue;
      const cleanName = personLabel.trim() || 'Guest';

      const existingSub = currentSubmissions.find(
        (s) => s.name.toLowerCase() === cleanName.toLowerCase()
      );

      const mergedIntervals = [
        ...(existingSub?.intervals || []).map(({ day: d, start: s, end: en, title: t }) => ({
          day: d,
          start: s,
          end: en,
          ...(t ? { title: t } : {}),
        })),
        ...newSlots,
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
        throw new Error(errorText || 'Failed to save schedule');
      }
    }

    await fetchEventData();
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
      await submitGroupedEntries({ [cleanName]: [newInterval] });
      setPopupOpen(false);
      setImportStatus(`Saved "${cleanTitle}" on ${popupDay} (${popupStart}–${popupEnd}).`);
    } catch (err) {
      console.error('Error saving event:', err);
      alert(`Error saving event: ${err.message}`);
    } finally {
      setSavingEvent(false);
    }
  };

  const parseICSContent = (icsText) => {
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
      const year = parseInt(clean.substring(0, 4), 10);
      const month = parseInt(clean.substring(4, 6), 10) - 1;
      const dayNum = parseInt(clean.substring(6, 8), 10);
      const hour = parseInt(clean.substring(9, 11) || '0', 10);
      const min = parseInt(clean.substring(11, 13) || '0', 10);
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

    return parsedSlots;
  };

  const splitSpreadsheetLine = (line) => {
    const delimiter = line.includes('\t') ? '\t' : ',';
    const cells = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === delimiter && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  };

  const extractTimeRange = (rawRange) => {
    if (!rawRange) return null;
    const match = String(rawRange).match(
      /(\d{1,2}(?::\d{2})?(?:\s*(?:am|pm))?)\s*[-–to]+\s*(\d{1,2}(?::\d{2})?(?:\s*(?:am|pm))?)/i
    );
    if (!match) return null;
    const sMin = toMinutes(match[1]);
    const eMin = toMinutes(match[2]);
    if (sMin < 0 || eMin < 0 || sMin >= eMin) return null;
    return { start: minutesToHHMM(sMin), end: minutesToHHMM(eMin) };
  };

  // Handles:
  // Case 1: Multi-person rows (e.g., Name/Person, Day, Start, End, Title or Name, Day, 09:00-11:00, Title)
  // Case 2: Class/timetable rows (Day, Start, End, Class or Day, 09:00-11:00, Class) OR matrix grid (Time, Mon, Tue...)
  const parseSpreadsheetRows = (rows, defaultPerson) => {
    const grouped = {};
    const addSlot = (person, slot) => {
      const key = (person || defaultPerson || 'Timetable').trim();
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(slot);
    };

    const nonEmptyRows = rows
      .map((r) => r.map((c) => (c == null ? '' : String(c).trim())))
      .filter((r) => r.some(Boolean));

    if (nonEmptyRows.length === 0) return grouped;

    // Check if row 0 is a timetable matrix header with days across columns
    const headerDays = nonEmptyRows[0].map((cell) => normalizeDay(cell));
    const dayColumnIndices = headerDays
      .map((d, idx) => (d ? { day: d, idx } : null))
      .filter(Boolean);

    if (dayColumnIndices.length >= 2) {
      let matrixCount = 0;
      for (let r = 1; r < nonEmptyRows.length; r += 1) {
        const row = nonEmptyRows[r];
        let range = extractTimeRange(row[0]);
        if (!range) {
          const singleMin = toMinutes(row[0]);
          if (singleMin >= 0) {
            range = { start: minutesToHHMM(singleMin), end: minutesToHHMM(singleMin + 60) };
          }
        }
        if (!range) continue;

        dayColumnIndices.forEach(({ day: colDay, idx }) => {
          const cellVal = row[idx] || '';
          if (!cellVal || /^(free|open|available|-|no|x)$/i.test(cellVal)) return;
          addSlot(defaultPerson || 'Class Timetable', {
            day: colDay,
            start: range.start,
            end: range.end,
            title: cellVal,
          });
          matrixCount += 1;
        });
      }
      if (matrixCount > 0) return grouped;
    }

    // Detect header row to locate person, day, start, end, and title columns
    const firstLower = nonEmptyRows[0].map((c) => c.toLowerCase());
    const hasHeader = firstLower.some((c) =>
      ['name', 'person', 'member', 'user', 'student', 'nama', 'day', 'hari', 'start', 'mulai', 'time', 'waktu'].includes(c)
    );

    const personCol = hasHeader
      ? firstLower.findIndex((c) => ['name', 'person', 'member', 'user', 'student', 'nama'].includes(c))
      : -1;
    const dayCol = hasHeader
      ? firstLower.findIndex((c) => ['day', 'hari'].includes(c))
      : -1;
    const startCol = hasHeader
      ? firstLower.findIndex((c) => ['start', 'from', 'mulai', 'jam mulai'].includes(c))
      : -1;
    const endCol = hasHeader
      ? firstLower.findIndex((c) => ['end', 'to', 'selesai', 'jam selesai'].includes(c))
      : -1;
    const timeRangeCol = hasHeader
      ? firstLower.findIndex((c) => ['time', 'waktu', 'slot', 'range', 'jam'].includes(c))
      : -1;
    const titleCol = hasHeader
      ? firstLower.findIndex((c) => ['title', 'event', 'class', 'subject', 'course', 'activity', 'label', 'matkul', 'kelas'].includes(c))
      : -1;

    const startRowIdx = hasHeader ? 1 : 0;

    for (let i = startRowIdx; i < nonEmptyRows.length; i += 1) {
      const cells = nonEmptyRows[i];

      let rowPerson = personCol >= 0 ? cells[personCol] : '';
      let rowDay = dayCol >= 0 ? normalizeDay(cells[dayCol]) : null;
      let startStr = '';
      let endStr = '';
      let rowTitle = titleCol >= 0 ? cells[titleCol] : '';

      if (!rowDay) {
        // Fallback positional scan: find first day-like cell
        const foundDayIdx = cells.findIndex((c) => normalizeDay(c) !== null);
        if (foundDayIdx >= 0) {
          rowDay = normalizeDay(cells[foundDayIdx]);
          if (foundDayIdx > 0 && !rowPerson) {
            rowPerson = cells[0];
          }
          const rest = cells.filter((_, idx) => idx !== foundDayIdx && idx !== (foundDayIdx > 0 ? 0 : -1));
          const rangeFromRest = rest.map(extractTimeRange).find(Boolean);
          if (rangeFromRest) {
            startStr = rangeFromRest.start;
            endStr = rangeFromRest.end;
            if (!rowTitle) {
              rowTitle = rest.find((c) => !extractTimeRange(c)) || 'Schedule';
            }
          } else if (rest.length >= 2) {
            const sMin = toMinutes(rest[0]);
            const eMin = toMinutes(rest[1]);
            if (sMin >= 0 && eMin > sMin) {
              startStr = minutesToHHMM(sMin);
              endStr = minutesToHHMM(eMin);
              if (!rowTitle) rowTitle = rest[2] || 'Schedule';
            }
          }
        }
      } else {
        if (startCol >= 0 && endCol >= 0) {
          const sMin = toMinutes(cells[startCol]);
          const eMin = toMinutes(cells[endCol]);
          if (sMin >= 0 && eMin > sMin) {
            startStr = minutesToHHMM(sMin);
            endStr = minutesToHHMM(eMin);
          }
        }
        if ((!startStr || !endStr) && timeRangeCol >= 0) {
          const r = extractTimeRange(cells[timeRangeCol]);
          if (r) {
            startStr = r.start;
            endStr = r.end;
          }
        }
        if ((!startStr || !endStr)) {
          const r = cells.map(extractTimeRange).find(Boolean);
          if (r) {
            startStr = r.start;
            endStr = r.end;
          }
        }
        if (!rowTitle) {
          rowTitle = cells.find(
            (c, idx) =>
              idx !== personCol &&
              idx !== dayCol &&
              idx !== startCol &&
              idx !== endCol &&
              idx !== timeRangeCol &&
              c &&
              toMinutes(c) < 0 &&
              !extractTimeRange(c)
          ) || 'Schedule';
        }
      }

      if (rowDay && startStr && endStr && startStr < endStr) {
        addSlot(rowPerson || defaultPerson || 'Schedule', {
          day: rowDay,
          start: startStr,
          end: endStr,
          title: rowTitle || 'Schedule',
        });
      }
    }

    return grouped;
  };

  const processImportedFile = async (file) => {
    if (!file) return;
    const lowerName = file.name.toLowerCase();

    try {
      setSavingEvent(true);
      let grouped = {};
      let totalSlots = 0;

      if (lowerName.endsWith('.ics')) {
        const text = await file.text();
        const slots = parseICSContent(text);
        const person = participantName.trim() || 'Calendar Import';
        if (slots.length > 0) grouped[person] = slots;
        totalSlots = slots.length;
      } else if (
        lowerName.endsWith('.xlsx') ||
        lowerName.endsWith('.xls') ||
        lowerName.endsWith('.ods')
      ) {
        // Dynamically loads 'xlsx' if installed in the project
        const XLSX = await import('xlsx');
        const buffer = await file.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: 'array' });
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(firstSheet, { header: 1, raw: false });
        grouped = parseSpreadsheetRows(rows, participantName.trim() || file.name.replace(/\.[^.]+$/, ''));
        totalSlots = Object.values(grouped).reduce((acc, arr) => acc + arr.length, 0);
      } else if (
        lowerName.endsWith('.csv') ||
        lowerName.endsWith('.tsv') ||
        lowerName.endsWith('.txt')
      ) {
        const text = await file.text();
        const rows = text.split(/\r\n|\n|\r/).map(splitSpreadsheetLine);
        grouped = parseSpreadsheetRows(rows, participantName.trim() || file.name.replace(/\.[^.]+$/, ''));
        totalSlots = Object.values(grouped).reduce((acc, arr) => acc + arr.length, 0);
      } else {
        alert('Please upload a .ics calendar file or a spreadsheet (.xlsx, .csv, .tsv, .txt).');
        return;
      }

      if (totalSlots === 0) {
        alert('No valid schedule slots could be read from that file.');
        return;
      }

      await submitGroupedEntries(grouped);
      const peopleCount = Object.keys(grouped).length;
      setImportStatus(
        `Imported ${totalSlots} slot${totalSlots === 1 ? '' : 's'} across ${peopleCount} ${peopleCount === 1 ? 'person/schedule' : 'people/schedules'} from ${file.name}.`
      );
    } catch (err) {
      console.error('Import error:', err);
      alert(`Could not read file: ${err.message}. If uploading .xlsx, make sure the "xlsx" package is installed or export as .csv.`);
    } finally {
      setSavingEvent(false);
    }
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (file) processImportedFile(file);
    e.target.value = '';
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processImportedFile(file);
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
      <header className="sticky top-0 z-20 bg-white border-b border-[#E0E3E7] px-
