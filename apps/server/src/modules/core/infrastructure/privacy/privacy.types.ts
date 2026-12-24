import type { z } from 'zod';
import type { reportEventSchema, serverReportSchema } from './privacy';

type ServerReport = z.infer<typeof serverReportSchema>;

export type ScrubbedEvent = Omit<
  z.infer<typeof reportEventSchema>,
  'contexts'
> & {
  contexts?: z.infer<typeof reportEventSchema>['contexts'] &
    ServerReport['contexts'];
  fingerprint?: ServerReport['fingerprint'];
};
