import pino from 'pino';

/** Creates a named server-side logger. Default level is info; use 'debug' to see full data. */
export const createLogger = (name: string) => pino({ name });
