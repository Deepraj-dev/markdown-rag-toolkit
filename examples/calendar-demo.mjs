import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { ask } from 'markdown-rag-toolkit';
import { createMockCalendar } from './calendar-tools.mjs';

const calendar = createMockCalendar();
const listed = await ask('List my mock calendar events using list_events.', { tools: [calendar.listEvents] });
if (listed.status === 'error') throw new Error(listed.message);

const events = listed.toolResults?.find((result) => result.status === 'executed' && result.name === 'list_events')?.output;
if (!Array.isArray(events) || events.length === 0) throw new Error('The model did not list any events.');
console.log('Mock calendar events');
console.table(events);

const event = events[0];
const newStartsAt = new Date(Date.parse(event.startsAt) + 60 * 60 * 1000).toISOString();
const result = await ask(
  `Use reschedule_event to move "${event.title}" (eventId "${event.id}", expectedStartsAt "${event.startsAt}") to newStartsAt "${newStartsAt}".`,
  {
    tools: [calendar.rescheduleEvent],
    async approveToolCall(proposal) {
      console.log('Proposed calendar change');
      console.log(JSON.stringify(proposal, null, 2));
      const terminal = createInterface({ input: stdin, output: stdout });
      try {
        const answer = await terminal.question('Approve this exact change? [y/N] ');
        return answer.trim().toLowerCase() === 'y';
      } finally {
        terminal.close();
      }
    },
  },
);
if (result.status === 'error') throw new Error(result.message);
if (!result.toolResults?.length) throw new Error('The model did not propose a calendar change.');
console.log();
console.log(JSON.stringify(result.toolResults, null, 2));
