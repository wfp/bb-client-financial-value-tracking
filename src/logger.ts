export interface Logger {
  readonly namespace?: string;
  log?(message: string, context?: Record<string, unknown>): void;
  debug?(message: string, context?: Record<string, unknown>): void;
  warn?(message: string, context?: Record<string, unknown>): void;
  error?(message: string, context?: Record<string, unknown>): void;
}

export const consoleLogger: Logger = {
  log: (msg, ctx) => console.log(msg, ctx || ''),
  debug: (msg, ctx) => console.debug(msg, ctx || ''),
  warn: (msg, ctx) => console.warn(msg, ctx || ''),
  error: (msg, ctx) => console.error(msg, ctx || ''),
};
