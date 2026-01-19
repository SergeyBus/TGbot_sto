import { DateTime } from 'luxon';
import { env } from '../core/config.js';
import * as fs from 'fs';

interface Slot {
  time: string; // ISO string
  taken: boolean;
}

interface Booking {
  slotISO: string;
  cancelledAt?: number;
}

export async function ensureSlots(options: { 
  minFree?: number; 
  seedDays?: number; 
  maxDays?: number; 
  hours?: number[]; 
} = {}) {
  const { minFree = 12, seedDays = 14, maxDays = 28, hours = [11, 15, 19] } = options;
  
  // Read existing slots
  let slots: Slot[] = [];
  const slotsPath = './data/slots.json';
  if (fs.existsSync(slotsPath)) {
    slots = JSON.parse(fs.readFileSync(slotsPath, 'utf-8'));
  }
  
  // Read existing bookings
  let bookings: Booking[] = [];
  const bookingsPath = './data/bookings.json';
  if (fs.existsSync(bookingsPath)) {
    bookings = JSON.parse(fs.readFileSync(bookingsPath, 'utf-8'));
  }
  
  const nowTZ = DateTime.now().setZone(env.TIMEZONE);
  
  // Generate slots for seedDays period
  const generatedSlots = new Set<string>();
  
  for (let i = 0; i < seedDays; i++) {
    const currentDate = nowTZ.plus({ days: i });
    
    for (const hour of hours) {
      const slotTime = currentDate.set({ hour, minute: 0, second: 0, millisecond: 0 });
      
      // Only generate slots that are in the future
      if (slotTime > nowTZ) {
        generatedSlots.add(slotTime.toISO());
      }
    }
  }
  
  // Convert to array and sort
  const uniqueSlots = Array.from(generatedSlots).sort();
  
  // Create slot objects
  const newSlots: Slot[] = uniqueSlots.map(time => ({
    time,
    taken: false
  }));
  
  // Mark booked slots as taken
  for (const booking of bookings) {
    if (booking.cancelledAt) continue; // Skip cancelled bookings
    
    const slotIndex = newSlots.findIndex(slot => slot.time === booking.slotISO);
    if (slotIndex !== -1) {
      newSlots[slotIndex].taken = true;
    }
  }
  
  // Merge with existing slots
  const allSlotsMap = new Map<string, Slot>();
  
  // Add new slots
  for (const slot of newSlots) {
    allSlotsMap.set(slot.time, slot);
  }
  
  // Add existing slots that weren't covered in the new generation
  for (const slot of slots) {
    if (!allSlotsMap.has(slot.time)) {
      allSlotsMap.set(slot.time, slot);
    }
  }
  
  let allSlots = Array.from(allSlotsMap.values()).sort((a, b) => a.time.localeCompare(b.time));
  
  // Count free slots
  let freeCount = allSlots.filter(slot => !slot.taken).length;
  
  // If not enough free slots, extend the window
  let daysAdded = seedDays;
  while (freeCount < minFree && daysAdded < maxDays) {
    const nextDaySlots: Slot[] = [];
    
    // Add one more day
    for (const hour of hours) {
      const nextDate = nowTZ.plus({ days: daysAdded });
      const slotTime = nextDate.set({ hour, minute: 0, second: 0, millisecond: 0 });
      
      if (slotTime > nowTZ) {
        const timeStr = slotTime.toISO();
        if (!allSlotsMap.has(timeStr)) {
          nextDaySlots.push({ time: timeStr, taken: false });
          allSlotsMap.set(timeStr, { time: timeStr, taken: false });
        }
      }
    }
    
    allSlots = Array.from(allSlotsMap.values()).sort((a, b) => a.time.localeCompare(b.time));
    freeCount = allSlots.filter(slot => !slot.taken).length;
    daysAdded++;
  }
  
  // If still not enough free slots after reaching maxDays, add fallback slots for tomorrow
  if (freeCount < minFree) {
    const tomorrow = nowTZ.plus({ days: 1 }).startOf('day');
    const fallbackHours = [11, 15, 19];
    
    for (const hour of fallbackHours) {
      const slotTime = tomorrow.set({ hour, minute: 0, second: 0, millisecond: 0 });
      const timeStr = slotTime.toISO();
      
      if (!allSlotsMap.has(timeStr)) {
        allSlots.push({ time: timeStr, taken: false });
      }
    }
    
    allSlots = Array.from(new Map(allSlots.map(slot => [slot.time, slot])).values())
                  .sort((a, b) => a.time.localeCompare(b.time));
  }
  
  // Write slots to file
  fs.writeFileSync(slotsPath, JSON.stringify(allSlots, null, 2));
  
  // Calculate statistics for logging
  const freeSlots = allSlots.filter(slot => !slot.taken);
  const totalSlots = allSlots.length;
  
  // Get first and last available dates
  let firstDate = '';
  let lastDate = '';
  
  if (allSlots.length > 0) {
    const firstSlot = DateTime.fromISO(allSlots[0].time, { zone: env.TIMEZONE });
    const lastSlot = DateTime.fromISO(allSlots[allSlots.length - 1].time, { zone: env.TIMEZONE });
    
    firstDate = firstSlot.toISODate();
    lastDate = lastSlot.toISODate();
  }
  
  console.log(`Slots ready: free=${freeSlots.length} total=${totalSlots} window=${firstDate}...${lastDate}`);
  
  return allSlots;
}