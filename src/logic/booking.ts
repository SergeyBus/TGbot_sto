import { DateTime } from 'luxon';
import { env } from '../core/config.js';
import { readJSONFileSync, writeJSONFileSync } from '../utils/files.js';
import type { SessionData } from '../state/session.js';

interface Booking {
  id: string;
  state: 'pending' | 'confirmed' | 'cancelled';
  userId: number;
  username: string | null;
  chatId: number;
  contact: any;
  slotISO: string;
  summary: string;
  ts: number;
  cancelledAt?: number;
  car?: any;
}

const BOOKINGS_FILE = './data/bookings.json';

// Load existing bookings
export function loadBookings(): Booking[] {
  return readJSONFileSync<Booking[]>(BOOKINGS_FILE, []);
}

// Save bookings
export function saveBookings(bookings: Booking[]) {
  writeJSONFileSync(BOOKINGS_FILE, bookings);
}

// Get active bookings for a user
export function getUserActiveBookings(userId: number): Booking[] {
  const now = DateTime.now().setZone(env.TIMEZONE);
  const bookings = loadBookings();
  
  return bookings.filter(booking => 
    booking.userId === userId &&
    DateTime.fromISO(booking.slotISO, { zone: env.TIMEZONE }) > now &&
    !booking.cancelledAt &&
    ['pending', 'confirmed'].includes(booking.state)
  ).sort((a, b) => {
    return DateTime.fromISO(a.slotISO, { zone: env.TIMEZONE }).toMillis() - 
           DateTime.fromISO(b.slotISO, { zone: env.TIMEZONE }).toMillis();
  });
}

// Create a new booking
export async function createBooking(session: SessionData, userId: number, username: string | null, chatId: number) {
  if (!session.selectedTime || !session.contact) {
    throw new Error('Not enough data to create booking');
  }
  
  const bookings = loadBookings();
  
  // Check if slot is still available
  const slotIndex = bookings.findIndex(b => b.slotISO === session.selectedTime && !b.cancelledAt);
  if (slotIndex !== -1) {
    // Slot is taken, return alternatives
    const slotDate = DateTime.fromISO(session.selectedTime, { zone: env.TIMEZONE }).toISODate();
    const alternativeSlots = bookings
      .filter(b => {
        const bDate = DateTime.fromISO(b.slotISO, { zone: env.TIMEZONE });
        return bDate.toISODate() === slotDate && !b.cancelledAt;
      })
      .slice(0, 3); // Take first 3 alternatives
      
    return { success: false, alternatives: alternativeSlots };
  }
  
  // Create new booking
  const newBooking: Booking = {
    id: `booking_${Date.now()}_${userId}`,
    state: 'pending',
    userId,
    username,
    chatId,
    contact: session.contact,
    slotISO: session.selectedTime,
    summary: session.summary || 'Запрос не предоставлен',
    ts: Date.now(),
    car: session.selectedCar ? session.userCars?.find(c => c.id === session.selectedCar) : null
  };
  
  // Add to bookings
  const updatedBookings = [...bookings, newBooking];
  saveBookings(updatedBookings);
  
  return { success: true, booking: newBooking };
}

// Cancel a booking
export function cancelBooking(bookingId: string, userId: number) {
  const bookings = loadBookings();
  const bookingIndex = bookings.findIndex(b => b.id === bookingId && b.userId === userId);
  
  if (bookingIndex === -1) {
    return { success: false, error: 'Booking not found' };
  }
  
  bookings[bookingIndex].state = 'cancelled';
  bookings[bookingIndex].cancelledAt = Date.now();
  
  saveBookings(bookings);
  return { success: true };
}