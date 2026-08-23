type LogMeta = Record<string, unknown>;

const timestamp = (): string => new Date().toISOString();

const format = (level: string, message: string, meta?: LogMeta): string =>
  meta ? `[${timestamp()}] [${level}] ${message} ${JSON.stringify(meta)}` : `[${timestamp()}] [${level}] ${message}`;

const logger = {
  info(message: string, meta?: LogMeta): void {
    console.log(format("INFO", message, meta));
  },
  warn(message: string, meta?: LogMeta): void {
    console.warn(format("WARN", message, meta));
  },
  error(message: string, meta?: LogMeta): void {
    console.error(format("ERROR", message, meta));
  },
};

export default logger;
