import { supportsColor } from "./colors";

export const TITLE_TEXT = `
 ██████╗ ███████╗████████╗████████╗███████╗██████╗
 ██╔══██╗██╔════╝╚══██╔══╝╚══██╔══╝██╔════╝██╔══██╗
 ██████╔╝█████╗     ██║      ██║   █████╗  ██████╔╝
 ██╔══██╗██╔══╝     ██║      ██║   ██╔══╝  ██╔══██╗
 ██████╔╝███████╗   ██║      ██║   ███████╗██║  ██║
 ╚═════╝ ╚══════╝   ╚═╝      ╚═╝   ╚══════╝╚═╝  ╚═╝

 ████████╗    ███████╗████████╗ █████╗  ██████╗██╗  ██╗
 ╚══██╔══╝    ██╔════╝╚══██╔══╝██╔══██╗██╔════╝██║ ██╔╝
    ██║       ███████╗   ██║   ███████║██║     █████╔╝
    ██║       ╚════██║   ██║   ██╔══██║██║     ██╔═██╗
    ██║       ███████║   ██║   ██║  ██║╚██████╗██║  ██╗
    ╚═╝       ╚══════╝   ╚═╝   ╚═╝  ╚═╝ ╚═════╝╚═╝  ╚═╝
 `;

const catppuccinTheme = {
  pink: "#F5C2E7",
  mauve: "#CBA6F7",
  red: "#F38BA8",
  maroon: "#E78284",
  peach: "#FAB387",
  yellow: "#F9E2AF",
  green: "#A6E3A1",
  teal: "#94E2D5",
  sky: "#89DCEB",
  sapphire: "#74C7EC",
  lavender: "#B4BEFE",
};

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace(/^#/, "");
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
  ];
}

function renderGradientLine(line: string, palette: Array<[number, number, number]>): string {
  if (!supportsColor || line.length === 0) return line;
  const characters = Array.from(line);
  return characters
    .map((char, index) => {
      if (char === " " || char === "\t") return char;
      const progress = characters.length > 1 ? index / (characters.length - 1) : 0;
      const scaled = progress * (palette.length - 1);
      const leftIndex = Math.floor(scaled);
      const rightIndex = Math.min(leftIndex + 1, palette.length - 1);
      const fraction = scaled - leftIndex;
      const left = palette[leftIndex]!;
      const right = palette[rightIndex]!;
      const red = Math.round(left[0] + (right[0] - left[0]) * fraction);
      const green = Math.round(left[1] + (right[1] - left[1]) * fraction);
      const blue = Math.round(left[2] + (right[2] - left[2]) * fraction);
      return `\x1b[38;2;${red};${green};${blue}m${char}\x1b[39m`;
    })
    .join("");
}

function gradientText(text: string, colors: string[]): string {
  const palette = colors.map(hexToRgb);
  return text
    .split("\n")
    .map((line) => renderGradientLine(line, palette))
    .join("\n");
}

export const renderTitle = () => {
  const terminalWidth = process.stdout.columns || 80;
  const titleLines = TITLE_TEXT.split("\n");
  const titleWidth = Math.max(...titleLines.map((line) => line.length));
  const themeColors = Object.values(catppuccinTheme);

  if (terminalWidth < titleWidth) {
    console.log(gradientText(`Better T Stack`, themeColors));
  } else {
    console.log(gradientText(TITLE_TEXT, themeColors));
  }
};
