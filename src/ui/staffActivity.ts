import { id } from '../i18n/id';
import type { StaffState, StaffTask } from '../sim';

/** What an employee is doing, for the staff panel and the world tooltip. */
export function staffActivity(state: StaffState, task: StaffTask | null): string {
  if (!task) return id.staff.states[state];
  if (task.kind === 'RESTOCK') return id.staff.restocking(id.world.shelfNames[task.productId]);
  if (task.kind === 'GROOM') return id.staff.grooming(task.table);
  return id.staff.serving(task.register);
}
