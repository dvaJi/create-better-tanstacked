const argv = process.argv;
const env = process.env;

export const supportsColor = Boolean(
  !(env.NO_COLOR || argv.includes("--no-color")) &&
  (env.FORCE_COLOR ||
    argv.includes("--color") ||
    process.platform === "win32" ||
    (process.stdout.isTTY && env.TERM !== "dumb") ||
    env.CI),
);

function replaceClose(input: string, close: string, replace: string, index: number): string {
  let result = "";
  let cursor = 0;
  let currentIndex = index;
  while (currentIndex !== -1) {
    result += input.slice(cursor, currentIndex) + replace;
    cursor = currentIndex + close.length;
    currentIndex = input.indexOf(close, cursor);
  }
  return result + input.slice(cursor);
}

function formatter(open: string, close: string, replace = open) {
  return (input: string): string => {
    const value = `${input}`;
    const index = value.indexOf(close, open.length);
    return index !== -1
      ? open + replaceClose(value, close, replace, index) + close
      : open + value + close;
  };
}

const identity = (input: string): string => `${input}`;

function createColors(enabled = supportsColor) {
  const paint = enabled ? formatter : () => identity;
  return {
    isColorSupported: enabled,
    reset: paint("\x1b[0m", "\x1b[0m"),
    bold: paint("\x1b[1m", "\x1b[22m", "\x1b[22m\x1b[1m"),
    dim: paint("\x1b[2m", "\x1b[22m", "\x1b[22m\x1b[2m"),
    italic: paint("\x1b[3m", "\x1b[23m"),
    underline: paint("\x1b[4m", "\x1b[24m"),
    inverse: paint("\x1b[7m", "\x1b[27m"),
    hidden: paint("\x1b[8m", "\x1b[28m"),
    strikethrough: paint("\x1b[9m", "\x1b[29m"),
    black: paint("\x1b[30m", "\x1b[39m"),
    red: paint("\x1b[31m", "\x1b[39m"),
    green: paint("\x1b[32m", "\x1b[39m"),
    yellow: paint("\x1b[33m", "\x1b[39m"),
    blue: paint("\x1b[34m", "\x1b[39m"),
    magenta: paint("\x1b[35m", "\x1b[39m"),
    cyan: paint("\x1b[36m", "\x1b[39m"),
    white: paint("\x1b[37m", "\x1b[39m"),
    gray: paint("\x1b[90m", "\x1b[39m"),
    bgBlack: paint("\x1b[40m", "\x1b[49m"),
    bgRed: paint("\x1b[41m", "\x1b[49m"),
    bgGreen: paint("\x1b[42m", "\x1b[49m"),
    bgYellow: paint("\x1b[43m", "\x1b[49m"),
    bgBlue: paint("\x1b[44m", "\x1b[49m"),
    bgMagenta: paint("\x1b[45m", "\x1b[49m"),
    bgCyan: paint("\x1b[46m", "\x1b[49m"),
    bgWhite: paint("\x1b[47m", "\x1b[49m"),
    blackBright: paint("\x1b[90m", "\x1b[39m"),
    redBright: paint("\x1b[91m", "\x1b[39m"),
    greenBright: paint("\x1b[92m", "\x1b[39m"),
    yellowBright: paint("\x1b[93m", "\x1b[39m"),
    blueBright: paint("\x1b[94m", "\x1b[39m"),
    magentaBright: paint("\x1b[95m", "\x1b[39m"),
    cyanBright: paint("\x1b[96m", "\x1b[39m"),
    whiteBright: paint("\x1b[97m", "\x1b[39m"),
    bgBlackBright: paint("\x1b[100m", "\x1b[49m"),
    bgRedBright: paint("\x1b[101m", "\x1b[49m"),
    bgGreenBright: paint("\x1b[102m", "\x1b[49m"),
    bgYellowBright: paint("\x1b[103m", "\x1b[49m"),
    bgBlueBright: paint("\x1b[104m", "\x1b[49m"),
    bgMagentaBright: paint("\x1b[105m", "\x1b[49m"),
    bgCyanBright: paint("\x1b[106m", "\x1b[49m"),
    bgWhiteBright: paint("\x1b[107m", "\x1b[49m"),
  };
}

const pc = createColors();
export default pc;
