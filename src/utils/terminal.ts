export const logger = {
  info: console.log,
  success: console.log,
  warn: console.warn,
  error: (msg: string) => {
    process.exitCode = 2;
    console.error(msg);
  },
};
