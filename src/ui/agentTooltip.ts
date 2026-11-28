import { id } from '../i18n/id';
import type { AgentInfo } from '../worker/protocol';
import { staffActivity } from './staffActivity';

/** Title and detail lines for the tooltip of the person under the cursor. */
export function agentTooltip(info: AgentInfo): { title: string; lines: string[] } {
  switch (info.kind) {
    case 'cashier':
    case 'stocker':
    case 'groomer':
      return {
        title: `${info.name} (${id.staff.roles[info.kind]})`,
        lines: [staffActivity(info.state, info.task)],
      };
    case 'owner':
      return { title: `${info.name} (${id.world.owner})`, lines: [id.world.states[info.state]] };
    case 'customer':
      return {
        title: info.name,
        lines: [
          id.world.states[info.state],
          ...(info.items > 0 ? [id.world.items(info.items)] : []),
        ],
      };
  }
}
