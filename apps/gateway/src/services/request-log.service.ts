import type { RequestLogQueue } from '../queue/request-log-queue.js';
import type { RequestLogEntry } from '../types/request-log.js';

export class RequestLogService {
  constructor(private readonly queue: RequestLogQueue) {}

  async record(entry: RequestLogEntry): Promise<void> {
    try {
      await this.queue.enqueue(entry);
    } catch (error) {
      console.error('request log dropped:', error instanceof Error ? error.message : String(error));
    }
  }
}
