import { useApolloClient, useQuery } from '@apollo/client/react';
import { useCallback, useState } from 'react';
import type { MetricsQuery } from '../graphql/generated/graphql';
import { METRICS } from '../graphql/operations';
import { todayIn } from '../lib/period';

export type Metrics = MetricsQuery['dashboardMetrics'];

export const useMetrics = (timeZone: string) => {
  const client = useApolloClient();
  const [period, setPeriod] = useState(() => todayIn(timeZone));
  const { data, previousData, error } = useQuery(METRICS, { variables: period });

  const revalidate = useCallback(async () => {
    const today = todayIn(timeZone);
    // Si ya cambió el día, cambiar las variables dispara la consulta por sí solo.
    if (today.from !== period.from) setPeriod(today);
    else await client.query({ query: METRICS, variables: today, fetchPolicy: 'network-only' });
  }, [client, period.from, timeZone]);

  return { metrics: (data ?? previousData)?.dashboardMetrics, error, revalidate };
};
