#!/usr/bin/env node
import { createInterface, type Interface } from 'node:readline/promises';
import { run, wantsColour } from './cli.ts';

// A reader such as `head` may close the pipe early; that is not a failure.
for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code !== 'EPIPE') {
      throw error;
    }
  });
}

const isTty = process.stdout.isTTY === true;

let terminal: { readline: Interface; lines: AsyncIterator<string> } | undefined;

/** Opened by the first question only; the iterator keeps lines that are typed ahead. */
async function prompt(question: string): Promise<string> {
  if (terminal === undefined) {
    const readline = createInterface({ input: process.stdin, output: process.stdout });
    terminal = { readline, lines: readline[Symbol.asyncIterator]() };
  }
  terminal.readline.setPrompt(question);
  terminal.readline.prompt();
  // Ctrl-D and Ctrl-C close the interface, which ends the lines.
  const line = await terminal.lines.next();
  if (line.done) {
    throw new Error('The input was closed.');
  }
  return line.value;
}

process.exitCode = await run(process.argv.slice(2), {
  cwd: process.cwd(),
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
  colour: wantsColour(process.env, isTty),
  progress: isTty,
  ...(isTty && process.stdin.isTTY && { prompt }),
});
terminal?.readline.close();
