import type { MiddlewareFn } from 'telegraf';

// Throttle function to limit incoming messages
export function throttle(delay: number) {
  const throttledUsers = new Map<number, number>();

  return (ctx: any, next: () => void) => {
    const userId = ctx.from?.id;
    if (!userId) return next();

    const now = Date.now();
    const lastCall = throttledUsers.get(userId) || 0;

    if (now - lastCall >= delay) {
      throttledUsers.set(userId, now);
      return next();
    }
  };
}