/** The parts of EventSource the app uses. */
export interface LiveStream {
  onmessage: ((event: { data: string }) => void) | null;
  addEventListener(type: string, listener: () => void): void;
  close(): void;
}

/**
 * A small stand-in for EventSource that can send a sign-in token, which the browser's
 * own cannot. It does not reconnect: the vote panel already does that after silence.
 */
export class TokenStream implements LiveStream {
  onmessage: ((event: { data: string }) => void) | null = null;
  private readonly listeners = new Map<string, () => void>();
  private readonly abort = new AbortController();

  constructor(url: string, token: () => Promise<string | null>) {
    void this.read(url, token);
  }

  addEventListener(type: string, listener: () => void): void {
    this.listeners.set(type, listener);
  }

  close(): void {
    this.abort.abort();
  }

  private async read(url: string, token: () => Promise<string | null>): Promise<void> {
    try {
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${await token()}` },
        signal: this.abort.signal,
      });
      if (!response.ok || !response.body) return;
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        // Events end with a blank line. The last piece may still be arriving.
        const blocks = (buffer + decoder.decode(value, { stream: true })).split('\n\n');
        buffer = blocks.pop()!;
        blocks.forEach((block) => this.dispatch(block));
      }
    } catch {
      // Closed or disconnected.
    }
  }

  private dispatch(block: string): void {
    const field = (name: string) =>
      block
        .split('\n')
        .filter((line) => line.startsWith(`${name}:`))
        .map((line) => line.slice(name.length + 1).trim())
        .join('\n');
    const type = field('event');
    const data = field('data');
    if (type && type !== 'message') this.listeners.get(type)?.();
    else if (data) this.onmessage?.({ data });
  }
}
