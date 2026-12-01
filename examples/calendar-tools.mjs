import { defineTool } from 'markdown-rag-toolkit';
import { z } from 'zod';

export function createMockCalendar() {
  const events = new Map([
    ['planning', {
      id: 'planning',
      title: 'Sprint planning',
      startsAt: '2027-01-12T10:00:00.000Z',
      endsAt: '2027-01-12T10:30:00.000Z',
    }],
    ['review', {
      id: 'review',
      title: 'Release review',
      startsAt: '2027-01-13T15:00:00.000Z',
      endsAt: '2027-01-13T16:00:00.000Z',
    }],
  ]);

  const listEvents = defineTool({
    name: 'list_events',
    description: 'List calendar events with their stable IDs, titles, and current dates and times.',
    inputSchema: z.strictObject({}),
    execute: () => [...events.values()].map((event) => ({ ...event })),
  });

  const rescheduleEvent = defineTool({
    name: 'reschedule_event',
    description: 'Move the specified calendar event to the new start time while preserving its duration.',
    inputSchema: z.strictObject({
      eventId: z.string().min(1).describe('Stable ID returned by list_events'),
      expectedStartsAt: z.iso.datetime({ offset: true }).describe('The event’s current start time, with time zone'),
      newStartsAt: z.iso.datetime({ offset: true }).describe('The requested start time, with time zone'),
    }),
    requiresApproval: true,
    execute({ eventId, expectedStartsAt, newStartsAt }) {
      const event = events.get(eventId);
      if (!event) throw new Error('The calendar event no longer exists.');
      if (Date.parse(event.startsAt) !== Date.parse(expectedStartsAt)) {
        throw new Error('The event changed. List events again before proposing another move.');
      }
      const duration = Date.parse(event.endsAt) - Date.parse(event.startsAt);
      const startsAt = new Date(newStartsAt).toISOString();
      const endsAt = new Date(Date.parse(startsAt) + duration).toISOString();
      const updated = { ...event, startsAt, endsAt };
      events.set(eventId, updated);
      return { ...updated };
    },
  });

  return { listEvents, rescheduleEvent };
}
