#!/usr/bin/env node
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

process.exitCode = run(process.argv.slice(2), {
  cwd: process.cwd(),
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
  colour: wantsColour(process.env, isTty),
  progress: isTty,
});
