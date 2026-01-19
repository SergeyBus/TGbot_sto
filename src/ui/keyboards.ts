import type { InlineKeyboardMarkup, ReplyKeyboardMarkup } from 'telegraf/types';

export function getMainMenuKeyboard(): InlineKeyboardMarkup {
  return {
    inline_keyboard: [
      [
        { text: 'Записаться', callback_data: 'book_appointment' },
        { text: 'Подробнее', callback_data: 'show_about' }
      ],
      [
        { text: 'Мои записи', callback_data: 'show_my_bookings' },
        { text: 'Мои автомобили', callback_data: 'manage_cars' }
      ],
      [
        { text: 'Назад', callback_data: 'back_to_main' },
        { text: 'Меню', callback_data: 'back_to_menu' }
      ]
    ]
  };
}

export function getDayKeyboard(dates: string[], offset: number = 0): InlineKeyboardMarkup {
  const keyboard: any[][] = [];
  
  // Convert date strings to buttons (max 7 per row)
  for (let i = 0; i < dates.length; i += 7) {
    const row = dates.slice(i, i + 7).map(date => {
      const dateObj = new Date(date);
      const dayName = dateObj.toLocaleDateString('ru-RU', { weekday: 'short' });
      const dayNumber = dateObj.getDate();
      return {
        text: `${dayName} ${dayNumber}`,
        callback_data: `day:${date}`
      };
    });
    keyboard.push(row);
  }
  
  // Add navigation buttons
  keyboard.push([
    { text: '← Неделя', callback_data: 'prev_week' },
    { text: 'Неделя →', callback_data: 'next_week' }
  ]);
  
  // Add back buttons
  keyboard.push([
    { text: 'Назад', callback_data: 'back_to_menu' },
    { text: 'Меню', callback_data: 'back_to_menu' }
  ]);
  
  return { inline_keyboard: keyboard };
}

export function getTimeKeyboard(times: string[]): InlineKeyboardMarkup {
  const keyboard: any[][] = [];
  
  // Group times into rows (2-5 per row)
  for (let i = 0; i < times.length; i += 3) { // 3 per row seems reasonable
    const row = times.slice(i, i + 3).map(time => {
      const dateObj = new Date(time);
      const hours = dateObj.getHours().toString().padStart(2, '0');
      const minutes = dateObj.getMinutes().toString().padStart(2, '0');
      return {
        text: `${hours}:${minutes}`,
        callback_data: `time:${time}`
      };
    });
    keyboard.push(row);
  }
  
  // Add back button
  keyboard.push([
    { text: '← Назад к дням', callback_data: 'back_to_days' }
  ]);
  
  return { inline_keyboard: keyboard };
}

export function getContactKeyboard(ctx: any): any {
  const keyboard: any = {
    inline_keyboard: []
  };
  
  // Add username option if available
  if (ctx.from?.username) {
    keyboard.inline_keyboard.push([
      { text: 'Использовать @username', callback_data: 'use_username' }
    ]);
  }
  
  // Add enter contact option
  keyboard.inline_keyboard.push([
    { text: 'Ввести другой контакт', callback_data: 'enter_contact' }
  ]);
  
  // Add reply keyboard for phone
  const replyKeyboard: ReplyKeyboardMarkup = {
    keyboard: [[{
      text: 'Отправить телефон',
      request_contact: true
    }]],
    one_time_keyboard: true,
    resize_keyboard: true
  };
  
  // Return both inline and reply keyboards
  return {
    inline_keyboard: keyboard.inline_keyboard,
    one_time_keyboard: true,
    resize_keyboard: true
  };
}

export function getConfirmKeyboard(): InlineKeyboardMarkup {
  return {
    inline_keyboard: [
      [
        { text: 'Подтвердить', callback_data: 'confirm_booking' },
        { text: 'Отмена', callback_data: 'cancel_booking' }
      ],
      [
        { text: 'Назад', callback_data: 'back_to_menu' },
        { text: 'Меню', callback_data: 'back_to_menu' }
      ]
    ]
  };
}

export function getMyBookingsKeyboard(bookingId: string): InlineKeyboardMarkup {
  return {
    inline_keyboard: [
      [
        { text: 'Изменить время', callback_data: 'change_time' },
        { text: 'Отменить', callback_data: `cancel_my_booking:${bookingId}` }
      ],
      [
        { text: 'Назад', callback_data: 'back_to_menu' }
      ]
    ]
  };
}

export function getAboutKeyboard(): InlineKeyboardMarkup {
  return {
    inline_keyboard: [
      [
        { text: 'Записаться', callback_data: 'book_appointment' },
        { text: 'Меню', callback_data: 'back_to_menu' }
      ]
    ]
  };
}

export function getCarManagementKeyboard(): InlineKeyboardMarkup {
  return {
    inline_keyboard: [
      [
        { text: 'Добавить автомобиль', callback_data: 'add_car' },
        { text: 'Удалить автомобиль', callback_data: 'delete_car' }
      ],
      [
        { text: 'Выбрать автомобиль', callback_data: 'choose_car' },
        { text: 'Ввести vin номер', callback_data: 'enter_vin' }
      ],
      [
        { text: 'Назад', callback_data: 'back_to_menu' },
        { text: 'Меню', callback_data: 'back_to_menu' }
      ]
    ]
  };
}

export function getChooseCarKeyboard(cars: any[]): InlineKeyboardMarkup {
  const keyboard: any[][] = [];
  
  for (const car of cars) {
    keyboard.push([{
      text: `${car.make} ${car.model} (${car.year})`,
      callback_data: `select_car:${car.id}`
    }]);
  }
  
  keyboard.push([
    { text: 'Назад', callback_data: 'back_to_menu' }
  ]);
  
  return { inline_keyboard: keyboard };
}