export type AlchemyWriter = {
  writeLine(text?: string): void;
  blankLine(): void;
  indent(callback: () => void): void;
  toString(): string;
};

class IndentedWriter implements AlchemyWriter {
  private chunks: string[] = [];
  private indentLevel = 0;
  private atLineStart = true;

  writeLine(text = ""): void {
    if (!this.atLineStart) {
      this.chunks.push("\n");
      this.atLineStart = true;
    }
    if (text.length > 0) {
      for (const [index, line] of text.split("\n").entries()) {
        if (index > 0) this.chunks.push("\n");
        this.chunks.push(`${"  ".repeat(this.indentLevel)}${line}`);
      }
    }
    this.chunks.push("\n");
    this.atLineStart = true;
  }

  blankLine(): void {
    if (!this.atLineStart) {
      this.chunks.push("\n");
      this.atLineStart = true;
    }
    this.chunks.push("\n");
  }

  indent(callback: () => void): void {
    this.indentLevel += 1;
    try {
      callback();
    } finally {
      this.indentLevel -= 1;
    }
  }

  toString(): string {
    return this.chunks.join("");
  }
}

export function createAlchemyWriter(): AlchemyWriter {
  return new IndentedWriter();
}

export function writeLines(writer: AlchemyWriter, lines: readonly string[]): void {
  for (const line of lines) writer.writeLine(line);
}

export function writeObject(
  writer: AlchemyWriter,
  opening: string,
  body: () => void,
  closing: string,
): void {
  writer.writeLine(opening);
  writer.indent(body);
  writer.writeLine(closing);
}
