import { Telegraf, Context, session, type Middleware } from 'telegraf';
import { env } from './config.js';
import { initializeSession, type SessionData } from '../state/session.js';
import { ensureSlots } from '../logic/slots.js';
import { getMainMenuKeyboard, getDayKeyboard, getTimeKeyboard, getContactKeyboard, getConfirmKeyboard, getMyBookingsKeyboard, getAboutKeyboard, getCarManagementKeyboard, getChooseCarKeyboard } from '../ui/keyboards.js';
import { messages } from '../ui/texts.js';
import { DateTime } from 'luxon';
import { throttle } from '../utils/time.js';

// Extend context with session
interface MyContext extends Context {
  session: SessionData;
}

// Create bot instance
export const bot = new Telegraf<MyContext>(env.BOT_TOKEN);

// Add session middleware
bot.use(session());

// Initialize session for each user
bot.use(async (ctx, next) => {
  if (!ctx.session) {
    ctx.session = initializeSession();
  }
  await next();
});

// Throttle incoming messages to 300ms
bot.use(throttle(300));

// Set bot commands
bot.telegram.setMyCommands([
  { command: 'start', description: 'Начать работу с ботом' },
  { command: 'menu', description: 'Главное меню' },
  { command: 'book', description: 'Записаться на консультацию' },
  { command: 'my', description: 'Мои записи' },
  { command: 'help', description: 'Помощь' },
]);

// Set chat menu button
bot.telegram.setChatMenuButton();

// Start command
bot.start(async (ctx) => {
  // Send static message A
  await ctx.reply(messages.welcome_html, { parse_mode: 'HTML' });
  
  // Show live message B (main menu)
  await upsertLive(ctx, 'Главное меню\nВыберите действие:', getMainMenuKeyboard());
});

// Menu command
bot.command('menu', async (ctx) => {
  await upsertLive(ctx, 'Главное меню\nВыберите действие:', getMainMenuKeyboard());
});

// Book command
bot.command('book', async (ctx) => {
  ctx.session.state = 'pick_day';
  await showAvailableDays(ctx);
});

// My bookings command
bot.command('my', async (ctx) => {
  await showMyBookings(ctx);
});

// Help command
bot.command('help', async (ctx) => {
  await ctx.reply(messages.help_html, { parse_mode: 'HTML' });
});

// Contact handler
bot.on('contact', async (ctx) => {
  if (ctx.message && 'contact' in ctx.message && ctx.message.contact) {
    const contactInfo = ctx.message.contact;
    
    // Normalize phone number to +7 format
    let phoneNumber = contactInfo.phone_number;
    if (phoneNumber.startsWith('8')) {
      phoneNumber = '+7' + phoneNumber.substring(1);
    } else if (phoneNumber.startsWith('7') && !phoneNumber.startsWith('+7')) {
      phoneNumber = '+' + phoneNumber;
    }
    
    // Store contact information
    ctx.session.contact = {
      type: 'phone',
      value: phoneNumber,
      fullName: `${contactInfo.first_name}${contactInfo.last_name ? ' ' + contactInfo.last_name : ''}`
    };
    
    // Remove keyboard
    await ctx.replyWithHTML('Контакт получен: ' + phoneNumber, { 
      reply_markup: { remove_keyboard: true }
    });
    
    // Move to car selection
    await showCarSelection(ctx);
  }
});

// Handle callback queries
bot.on('callback_query', async (ctx) => {
  const callbackData = ctx.callbackQuery?.data;
  
  if (callbackData && callbackData.startsWith('day:')) {
    const dateStr = callbackData.split(':')[1];
    ctx.session.selectedDate = dateStr;
    ctx.session.state = 'pick_time';
    await showAvailableTimesForDay(ctx, dateStr);
  } else if (callbackData && callbackData.startsWith('time:')) {
    const timeStr = callbackData.split(':')[1];
    ctx.session.selectedTime = timeStr;
    ctx.session.state = 'awaiting_contact';
    
    // Show contact selection message
    const contactMsg = await ctx.reply('Как с вами связаться?\nВыберите удобный способ ниже.', {
      reply_markup: getContactKeyboard(ctx)
    });
    
    // Store the message ID for later editing
    ctx.session.contactMsgId = contactMsg.message_id;
  } else if (callbackData && callbackData.startsWith('use_username')) {
    if (ctx.from?.username) {
      ctx.session.contact = {
        type: 'username',
        value: '@' + ctx.from.username,
        fullName: `${ctx.from?.first_name}${ctx.from?.last_name ? ' ' + ctx.from?.last_name : ''}`
      };
      
      // Edit the contact message
      await ctx.editMessageText('Контакт получен: @' + ctx.from.username, { 
        reply_markup: { inline_keyboard: [] } 
      });
      
      // Move to car selection
      await showCarSelection(ctx);
    }
  } else if (callbackData && callbackData.startsWith('enter_contact')) {
    ctx.session.state = 'awaiting_manual_contact';
    await ctx.editMessageText('Введите ваш контакт для связи:');
  } else if (callbackData && callbackData.startsWith('confirm_booking')) {
    await confirmBooking(ctx);
  } else if (callbackData && callbackData.startsWith('cancel_booking')) {
    ctx.session.state = 'main';
    await upsertLive(ctx, 'Главное меню\nВыберите действие:', getMainMenuKeyboard());
  } else if (callbackData && callbackData.startsWith('back_to_menu')) {
    ctx.session.state = 'main';
    await upsertLive(ctx, 'Главное меню\nВыберите действие:', getMainMenuKeyboard());
  } else if (callbackData && callbackData.startsWith('back_to_days')) {
    ctx.session.state = 'pick_day';
    await showAvailableDays(ctx);
  } else if (callbackData && callbackData.startsWith('prev_week')) {
    ctx.session.currentWeekOffset = (ctx.session.currentWeekOffset || 0) - 7;
    await showAvailableDays(ctx);
  } else if (callbackData && callbackData.startsWith('next_week')) {
    ctx.session.currentWeekOffset = (ctx.session.currentWeekOffset || 0) + 7;
    await showAvailableDays(ctx);
  } else if (callbackData && callbackData.startsWith('add_car')) {
    await showAddCarForm(ctx);
  } else if (callbackData && callbackData.startsWith('delete_car')) {
    await showDeleteCarForm(ctx);
  } else if (callbackData && callbackData.startsWith('choose_car')) {
    await showChooseCarForm(ctx);
  } else if (callbackData && callbackData.startsWith('select_car:')) {
    const carId = callbackData.split(':')[1];
    ctx.session.selectedCar = carId;
    
    // Edit the car selection message
    const car = ctx.session.userCars?.find(c => c.id === carId);
    if (car) {
      await ctx.editMessageText(`Выбран автомобиль: ${car.make} ${car.model} (${car.year})\nVIN: ${car.vin || 'не указан'}`, {
        reply_markup: { inline_keyboard: [] }
      });
      
      // Show request message
      await showRequestMessage(ctx);
    }
  } else if (callbackData && callbackData.startsWith('skip_request')) {
    ctx.session.summary = 'Запрос не предоставлен';
    await showConfirmation(ctx);
  } else if (callbackData && callbackData.startsWith('change_time')) {
    ctx.session.state = 'pick_day';
    await showAvailableDays(ctx);
  } else if (callbackData && callbackData.startsWith('cancel_my_booking')) {
    // Need to temporarily store the callback data in session so the cancelBooking function can access it
    // The cancelBooking function will extract the booking ID from the callback data
    await cancelBooking(ctx);
  }

  await ctx.answerCbQuery();
});

// Handle text messages based on state
bot.on('text', async (ctx) => {
  const text = ctx.message.text;
  
  switch (ctx.session.state) {
    case 'awaiting_manual_contact':
      ctx.session.contact = {
        type: 'manual',
        value: text,
        fullName: `${ctx.from?.first_name}${ctx.from?.last_name ? ' ' + ctx.from?.last_name : ''}`
      };
      
      // Find and edit the contact message
      if (ctx.session.contactMsgId) {
        try {
          await ctx.telegram.editMessageText(
            ctx.chat.id,
            ctx.session.contactMsgId,
            undefined,
            `Контакт получен: ${text}`,
            { reply_markup: { inline_keyboard: [] } }
          );
        } catch (e) {
          console.error('Error editing contact message:', e);
        }
      } else {
        await ctx.reply(`Контакт получен: ${text}`);
      }
      
      // Move to car selection
      await showCarSelection(ctx);
      break;
      
    case 'awaiting_request':
      ctx.session.summary = text;
      await showConfirmation(ctx);
      break;
      
    case 'add_car_make':
      ctx.session.tempCar = { ...ctx.session.tempCar, make: text };
      ctx.session.state = 'add_car_model';
      await ctx.reply('Введите модель автомобиля:');
      break;
      
    case 'add_car_model':
      ctx.session.tempCar = { ...ctx.session.tempCar, model: text };
      ctx.session.state = 'add_car_year';
      await ctx.reply('Введите год выпуска автомобиля (например, 2020):');
      break;
      
    case 'add_car_year':
      const year = parseInt(text);
      if (isNaN(year) || year < 1900 || year > new Date().getFullYear() + 1) {
        await ctx.reply('Некорректный год. Пожалуйста, введите корректный год выпуска:');
        return;
      }
      ctx.session.tempCar = { ...ctx.session.tempCar, year };
      ctx.session.state = 'add_car_vin';
      await ctx.reply('Введите VIN номер автомобиля (или отправьте "-" если не знаете):');
      break;
      
    case 'add_car_vin':
      const vin = text !== '-' ? text : '';
      ctx.session.tempCar = { ...ctx.session.tempCar, vin };
      
      // Add car to user's cars
      if (!ctx.session.userCars) {
        ctx.session.userCars = [];
      }
      
      if (ctx.session.userCars.length >= 5) {
        await ctx.reply('Вы не можете добавить больше 5 автомобилей.');
        ctx.session.state = 'main';
        return;
      }
      
      const newCar = {
        id: `car_${Date.now()}`,
        make: ctx.session.tempCar?.make || '',
        model: ctx.session.tempCar?.model || '',
        year: ctx.session.tempCar?.year || new Date().getFullYear(),
        vin: ctx.session.tempCar?.vin || ''
      };
      
      ctx.session.userCars.push(newCar);
      
      await ctx.reply('Автомобиль успешно добавлен!');
      ctx.session.state = 'main';
      await upsertLive(ctx, 'Главное меню\nВыберите действие:', getMainMenuKeyboard());
      break;
      
    case 'delete_car_select':
      const carIndex = ctx.session.userCars?.findIndex(car => 
        `${car.make} ${car.model}`.toLowerCase().includes(text.toLowerCase())
      );
      
      if (carIndex !== undefined && carIndex >= 0) {
        ctx.session.userCars?.splice(carIndex, 1);
        await ctx.reply('Автомобиль удален!');
      } else {
        await ctx.reply('Автомобиль не найден. Попробуйте снова.');
        return;
      }
      
      ctx.session.state = 'main';
      await upsertLive(ctx, 'Главное меню\nВыберите действие:', getMainMenuKeyboard());
      break;
      
    default:
      // If we're in the main state, show the menu
      if (ctx.session.state === 'main') {
        await upsertLive(ctx, 'Главное меню\nВыберите действие:', getMainMenuKeyboard());
      }
      break;
  }
});

// Helper function to update or send live message
export async function upsertLive(ctx: MyContext, html: string, kb: any) {
  if (ctx.session.liveMsgId) {
    try {
      await ctx.telegram.editMessageText(
        ctx.chat?.id || ctx.from?.id,
        ctx.session.liveMsgId,
        undefined,
        html,
        { 
          parse_mode: 'HTML',
          reply_markup: kb 
        }
      );
    } catch (error: any) {
      // If edit fails (e.g. message not found), send a new message
      if (error.code === 400 || error.code === 403) {
        const msg = await ctx.reply(html, { 
          parse_mode: 'HTML',
          reply_markup: kb 
        });
        ctx.session.liveMsgId = msg.message_id;
      }
    }
  } else {
    const msg = await ctx.reply(html, { 
      parse_mode: 'HTML',
      reply_markup: kb 
    });
    ctx.session.liveMsgId = msg.message_id;
  }
}

// Helper function to show available days
async function showAvailableDays(ctx: MyContext) {
  const slots = await ensureSlots();
  const now = DateTime.now().setZone(env.TIMEZONE);
  const offset = ctx.session.currentWeekOffset || 0;
  
  // Get dates for the current week view (7 days starting from now + offset)
  const startDate = now.plus({ days: offset }).startOf('day');
  const endDate = startDate.plus({ days: 6 }).endOf('day');
  
  // Filter slots for the current week view
  const availableDates = new Set<string>();
  slots.forEach(slot => {
    const slotDate = DateTime.fromISO(slot.time, { zone: env.TIMEZONE });
    if (slotDate >= startDate && slotDate <= endDate && !slot.taken) {
      availableDates.add(slotDate.toISODate());
    }
  });
  
  // Convert to sorted array
  const sortedDates = Array.from(availableDates).sort();
  
  // Show the keyboard with available dates
  await upsertLive(ctx, 'Выберите день:', getDayKeyboard(sortedDates, offset));
}

// Helper function to show available times for a specific day
async function showAvailableTimesForDay(ctx: MyContext, dateStr: string) {
  const slots = await ensureSlots();
  
  // Filter slots for the selected date that are not taken
  const availableSlots = slots
    .filter(slot => {
      const slotDate = DateTime.fromISO(slot.time, { zone: env.TIMEZONE });
      return slotDate.toISODate() === dateStr && !slot.taken;
    })
    .map(slot => slot.time);
  
  // Remove duplicates and sort
  const uniqueTimes = [...new Set(availableSlots)].sort();
  
  await upsertLive(ctx, `Доступные времена на ${formatDate(dateStr || '')}:`, getTimeKeyboard(uniqueTimes));
}

// Helper function to show car selection message
async function showCarSelection(ctx: MyContext) {
  const carMsg = await ctx.reply('Мои автомобили:\nДобавить автомобиль', {
    reply_markup: getCarManagementKeyboard()
  });
  
  // Store the message ID for later editing
  ctx.session.carMsgId = carMsg.message_id;
}

// Helper function to show add car form
async function showAddCarForm(ctx: MyContext) {
  ctx.session.tempCar = {};
  ctx.session.state = 'add_car_make';
  await ctx.reply('Введите марку автомобиля:');
}

// Helper function to show delete car form
async function showDeleteCarForm(ctx: MyContext) {
  if (!ctx.session.userCars || ctx.session.userCars.length === 0) {
    await ctx.reply('У вас нет добавленных автомобилей.');
    return;
  }
  
  ctx.session.state = 'delete_car_select';
  await ctx.reply('Введите название автомобиля для удаления (марка или модель):');
}

// Helper function to show choose car form
async function showChooseCarForm(ctx: MyContext) {
  if (!ctx.session.userCars || ctx.session.userCars.length === 0) {
    await ctx.reply('У вас нет добавленных автомобилей. Сначала добавьте автомобиль.');
    return;
  }
  
  await ctx.reply('Выберите автомобиль:', {
    reply_markup: getChooseCarKeyboard(ctx.session.userCars)
  });
}

// Helper function to show request message
async function showRequestMessage(ctx: MyContext) {
  ctx.session.state = 'awaiting_request';
  
  const requestMsg = await ctx.reply('Кратко опишите запрос на консультацию\nНапишите сообщение ниже. Если сложно — нажмите «Пропустить».', {
    reply_markup: { 
      inline_keyboard: [[{ text: 'Пропустить', callback_data: 'skip_request' }], [{ text: 'Назад', callback_data: 'back_to_menu' }]] 
    }
  });
  
  // Store the message ID for later reference
  ctx.session.requestMsgId = requestMsg.message_id;
  
  // Set up reminder after 30 seconds
  setTimeout(async () => {
    if (ctx.session.state === 'awaiting_request') {
      try {
        await ctx.telegram.sendMessage(ctx.chat?.id || ctx.from?.id, 'Жду ваш запрос...');
      } catch (e) {
        console.error('Error sending reminder:', e);
      }
    }
  }, 30000); // 30 seconds
}

// Helper function to show confirmation
async function showConfirmation(ctx: MyContext) {
  if (!ctx.session.selectedTime || !ctx.session.contact) {
    await ctx.reply('Произошла ошибка: недостаточно данных для подтверждения.');
    return;
  }
  
  const slotTime = DateTime.fromISO(ctx.session.selectedTime!, { zone: env.TIMEZONE });
  
  const confirmationText = `Проверьте данные\nДата: ${formatDate(slotTime.toISODate() || '')}\nВремя: ${slotTime.toFormat('HH:mm')}\nКонтакт: ${ctx.session.contact!.value}\nЗапрос: ${ctx.session.summary || 'Не предоставлен'}`;
  
  await upsertLive(ctx, confirmationText, getConfirmKeyboard());
  ctx.session.state = 'confirm';
}

// Helper function to confirm booking
async function confirmBooking(ctx: MyContext) {
  if (!ctx.session.selectedTime || !ctx.session.contact) {
    await ctx.reply('Произошла ошибка: недостаточно данных для создания брони.');
    return;
  }
  
  // Re-read files to ensure we have latest data
  const slots = await ensureSlots();
  
  // Check if slot is still available
  const slotIndex = slots.findIndex(s => s.time === ctx.session.selectedTime && !s.taken);
  if (slotIndex === -1) {
    // Slot is taken, suggest alternatives
    const slotDate = DateTime.fromISO(ctx.session.selectedTime!, { zone: env.TIMEZONE }).toISODate();
    const availableSlots = slots
      .filter(s => {
        const sDate = DateTime.fromISO(s.time, { zone: env.TIMEZONE });
        return sDate.toISODate() === slotDate && !s.taken;
      })
      .slice(0, 3); // Take first 3 alternatives
      
    if (availableSlots.length > 0) {
      const altTimes = availableSlots.map(s => s.time);
      await upsertLive(ctx, 'Этот слот уже занят. Выберите альтернативное время:', getTimeKeyboard(altTimes));
      return;
    } else {
      await ctx.reply('К сожалению, все слоты на эту дату заняты. Пожалуйста, выберите другую дату.');
      ctx.session.state = 'pick_day';
      await showAvailableDays(ctx);
      return;
    }
  }
  
  // Mark slot as taken in memory
  slots[slotIndex].taken = true;
  
  // Save updated slots
  import('fs').then(fs => {
    fs.writeFileSync('./data/slots.json', JSON.stringify(slots, null, 2));
  });
  
  // Create booking using the booking logic
  const userId = ctx.from?.id;
  const username = ctx.from?.username || null;
  const chatId = ctx.chat?.id || ctx.from?.id;

  if (!userId) {
    await ctx.reply('Ошибка: не удалось получить ID пользователя.');
    return;
  }

  const { success, booking, alternatives } = await import('../logic/booking.js').then(m => 
    m.createBooking(ctx.session, userId, username, chatId)
  );
  
  if (!success) {
    // This shouldn't happen since we checked availability above, but handle it anyway
    if (alternatives && alternatives.length > 0) {
      const altTimes = alternatives.map((b: any) => b.slotISO);
      await upsertLive(ctx, 'Этот слот уже занят. Выберите альтернативное время:', getTimeKeyboard(altTimes));
      return;
    } else {
      await ctx.reply('К сожалению, все слоты на эту дату заняты. Пожалуйста, выберите другую дату.');
      ctx.session.state = 'pick_day';
      await showAvailableDays(ctx);
      return;
    }
  }
  
  // Send confirmation to user
  const slotTime = DateTime.fromISO(ctx.session.selectedTime!, { zone: env.TIMEZONE });
  await ctx.reply(`Запись создана\n${formatDate(slotTime.toISODate() || '')}, ${slotTime.toFormat('HH:mm')}\nЧто дальше: мы подтвердим время и пришлём ссылку.`);
  
  // Update session state
  ctx.session.state = 'main';
  
  // Show menu
  await upsertLive(ctx, 'Главное меню\nВыберите действие:', getMainMenuKeyboard());
}

// Helper function to show user's bookings
async function showMyBookings(ctx: MyContext) {
  const userId = ctx.from?.id;
  
  if (!userId) {
    await ctx.reply('Ошибка: не удалось получить ID пользователя.');
    return;
  }
  
  const activeBookings = await import('../logic/booking.js').then(m => 
    m.getUserActiveBookings(userId)
  );
  
  if (activeBookings.length === 0) {
    await ctx.reply('У вас нет активных записей.');
    return;
  }
  
  // Show the nearest booking
  const nearestBooking = activeBookings[0];
  const bookingTime = DateTime.fromISO(nearestBooking.slotISO, { zone: env.TIMEZONE });
  
  const bookingDetails = `Ваша ближайшая запись:\nДата: ${formatDate(bookingTime.toISODate() || '')}\nВремя: ${bookingTime.toFormat('HH:mm')}\nСостояние: ${nearestBooking.state}\nКонтакт: ${nearestBooking.contact.value}\nЗапрос: ${nearestBooking.summary}`;
  
  await ctx.reply(bookingDetails, { 
    reply_markup: getMyBookingsKeyboard(nearestBooking.id) 
  });
}

// Helper function to cancel a booking
async function cancelBooking(ctx: MyContext) {
  // Extract booking ID from the callback data
  const callbackData = ctx.callbackQuery?.data;
  if (!callbackData || !callbackData.includes(':')) {
    await ctx.reply('Ошибка: неверный формат запроса.');
    return;
  }
  
  const bookingId = callbackData.split(':')[1];
  const userId = ctx.from?.id;
  
  if (!userId) {
    await ctx.reply('Ошибка: не удалось получить ID пользователя.');
    return;
  }

  const result = await import('../logic/booking.js').then(m => 
    m.cancelBooking(bookingId, userId)
  );
  
  if (result.success) {
    await ctx.reply('Ваша запись была отменена.');
  } else {
    await ctx.reply(result.error || 'Ошибка при отмене записи.');
  }
  
  ctx.session.state = 'main';
  await upsertLive(ctx, 'Главное меню\nВыберите действие:', getMainMenuKeyboard());
}

// Helper function to format date for display
function formatDate(dateStr: string): string {
  const date = DateTime.fromISO(dateStr, { zone: env.TIMEZONE });
  return date.toFormat('dd.MM.yyyy');
}