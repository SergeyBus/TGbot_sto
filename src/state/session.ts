export interface Car {
  id: string;
  make: string;
  model: string;
  year: number;
  vin?: string;
}

export interface Contact {
  type: 'phone' | 'username' | 'manual';
  value: string;
  fullName: string;
}

export interface SessionData {
  state: string;
  liveMsgId?: number;
  contactMsgId?: number;
  carMsgId?: number;
  requestMsgId?: number;
  contact?: Contact;
  selectedDate?: string;
  selectedTime?: string;
  selectedCar?: string;
  summary?: string;
  currentWeekOffset?: number;
  userCars?: Car[];
  tempCar?: Partial<Car>;
}

export function initializeSession(): SessionData {
  return {
    state: 'main'
  };
}