import qrcode from "qrcode-generator";

const QUIET_ZONE = 4;
// 256-color black on white keeps the code scannable on dark terminal themes.
const COLORS = "\x1b[38;5;16;48;5;231m";
const RESET = "\x1b[0m";

/** The code's squares, one string per row: "1" is dark. No quiet zone. */
export function qrModules(text: string): string[] {
  const code = qrcode(0, "M");
  code.addData(text, "Byte");
  code.make();
  const size = code.getModuleCount();
  return Array.from({ length: size }, (_, row) =>
    Array.from({ length: size }, (_, col) =>
      code.isDark(row, col) ? "1" : "0",
    ).join(""),
  );
}

/**
 * Render text as a QR code using half-block characters, two modules per row.
 * Colors are explicit because a code with inverted contrast often fails to scan.
 */
export function renderTerminalQr(text: string): string {
  const code = qrModules(text);
  const size = code.length;
  const dark = (row: number, col: number) => code[row]?.[col] === "1";
  const lines: string[] = [];
  for (let row = -QUIET_ZONE; row < size + QUIET_ZONE; row += 2) {
    let line = COLORS;
    for (let col = -QUIET_ZONE; col < size + QUIET_ZONE; col++) {
      const top = dark(row, col);
      const bottom = dark(row + 1, col);
      line += top && bottom ? "█" : top ? "▀" : bottom ? "▄" : " ";
    }
    lines.push(line + RESET);
  }
  return lines.join("\n");
}
