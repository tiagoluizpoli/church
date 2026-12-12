import {
  cancelDialogReady,
  chooseMenuItem,
  closeCancelDone,
  confirmCancel,
  toastsGone,
} from '../_planning/helpers';
import { act } from '@/journey';

/** "Cancelar bloco" on a time block row of the expanded Event, confirmed. */
export function cancelBlockSteps(label: string) {
  return [
    act(`choose Cancelar bloco on ${label}`, async ({ page }) => {
      await chooseMenuItem(page, label, 'Cancelar bloco');
      await cancelDialogReady(page);
    }),
    act(`type cancelar and confirm ${label}`, ({ page }) =>
      confirmCancel(page, { confirm: 'Cancelar bloco' }),
    ),
    toastsGone(`the toasts for ${label} close`),
    act(`press Fechar for ${label}`, ({ page }) => closeCancelDone(page)),
  ];
}
