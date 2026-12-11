export interface SseEvent {
  event: string;
  data: string;
}

/** Turns the text of a server-sent event stream, in whatever pieces it arrives, into whole events. */
export class SseParser {
  private buffer = '';

  push(chunk: string): SseEvent[] {
    this.buffer += chunk;
    const blocks = this.buffer.split(/\r?\n\r?\n/);
    this.buffer = blocks.pop() ?? ''; // not finished yet
    return blocks.map(block => {
      const lines = block.split(/\r?\n/);
      const field = (name: string) => lines.filter(l => l.startsWith(name + ':'))
        .map(l => l.slice(name.length + 1).replace(/^ /, '')).join('\n');
      return { event: field('event'), data: field('data') };
    });
  }
}
