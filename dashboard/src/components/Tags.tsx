import type { OrderPriority, OrderStatus } from '../graphql/generated/graphql';
import { PRIORITY_LABEL, STATUS_LABEL } from '../lib/labels';
import { Icon } from './Icon';

export const StatusTag = ({ status }: { status: OrderStatus }) => (
  <span className={`status status-${status.toLowerCase()}`}>
    <Icon name={status} />
    {STATUS_LABEL[status]}
  </span>
);

export const PriorityTag = ({ priority }: { priority: OrderPriority }) => (
  <span className={`priority priority-${priority.toLowerCase()}`}>
    {priority === 'URGENT' && <Icon name="alert" />}
    {PRIORITY_LABEL[priority]}
  </span>
);
