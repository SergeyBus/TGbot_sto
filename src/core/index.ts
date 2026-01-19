import { env } from './config.js';
import { bot } from './bot.js';
import { ensureSlots } from '../logic/slots.js';

async function main() {
  // Гарантированная генерация слотов
  await ensureSlots();
  
  // Запуск бота
  bot.launch();
  console.log('Бот запущен...');
}

main().catch(console.error);

// Graceful shutdown
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));