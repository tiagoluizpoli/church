// PROTOTYPE (wayfinder #1095): Church-wide Rooms list and the live view slot in the Kids area.
// Room fields live on the Sector (Ministry › Estrutura); this list is the Kids leader's overview.
import { useState } from 'react';
import { RoomDialog } from './hosts';
import { ageLabel, type ProtoRoom, useProto } from './store';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';

export function RoomsTable() {
  const s = useProto();
  const [editing, setEditing] = useState<ProtoRoom | null>(null);
  const points = (r: ProtoRoom) =>
    s.points
      .filter((p) => !p.archived && p.roomIds.includes(r.id))
      .map((p) => p.name);
  return (
    <section className="surface-panel space-y-4 p-4">
      <div className="workspace-section-header">
        <h2 className="font-semibold text-lg">Salas</h2>
        <p className="workspace-section-description">
          Todas as salas de check-in da igreja, de todos os ministérios com
          check-in ligado. Uma sala é um setor marcado como sala na Estrutura do
          ministério.
        </p>
      </div>
      <DataTable<ProtoRoom>
        aria-label="Salas"
        columns={[
          { id: 'name', name: 'Sala', isRowHeader: true },
          { id: 'age', name: 'Idade' },
          { id: 'size', name: 'Tamanho' },
          { id: 'points', name: 'Pontos' },
          { id: 'shift', name: 'Escala' },
          { id: 'actions', name: 'Ações' },
        ]}
        items={s.rooms}
        dependencies={[s]}
        rowId={({ item }) => item.id}
        renderCell={({ item, column }) => {
          if (column.id === 'name')
            return (
              <span>
                <span className="font-medium">{item.name}</span>{' '}
                <span className="text-muted-foreground">{item.ministry}</span>
              </span>
            );
          if (column.id === 'age') return ageLabel(item);
          if (column.id === 'size')
            return (
              <span className="text-muted-foreground">
                {item.max ? `até ${item.max}` : 'sem limite'}
                {item.perVolunteer
                  ? ` · ${item.perVolunteer} por voluntário`
                  : ''}
              </span>
            );
          if (column.id === 'points') {
            const names = points(item);
            return names.length ? (
              names.join(', ')
            ) : (
              <Badge variant="destructive">Nenhum ponto</Badge>
            );
          }
          if (column.id === 'shift')
            return item.hasPublishedShift ? (
              <Badge variant="secondary">Turno publicado</Badge>
            ) : (
              <Badge variant="outline">Sem turno, não abre sozinha</Badge>
            );
          return null;
        }}
        rowActions={({ item }) => (
          <div className="flex w-full justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditing(item)}
            >
              Editar
            </Button>
          </div>
        )}
        renderMobileCard={({ item }) => (
          <div className="surface-subtle workspace-panel flex items-center justify-between gap-2">
            <span className="text-sm">
              {item.name} · {ageLabel(item)}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditing(item)}
            >
              Editar
            </Button>
          </div>
        )}
        emptyContent={
          <p className="text-muted-foreground text-sm" role="status">
            Nenhuma sala ainda. Marque setores como sala na Estrutura de um
            ministério com check-in ligado.
          </p>
        }
      />
      {editing ? (
        <RoomDialog
          sector={{ id: editing.id, name: editing.name }}
          ministryName={editing.ministry}
          existing={editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </section>
  );
}

/** The service-day live view decided in #1094, shown in place (its own fake data). */
export function LiveViewSlot() {
  return (
    <section className="surface-panel space-y-3 p-4">
      <div className="workspace-section-header">
        <h2 className="font-semibold text-lg">Ao vivo</h2>
        <p className="workspace-section-description">
          Quem está em cada sala agora. Esta tela veio do protótipo das telas da
          equipe (outra decisão, com outros dados de exemplo).
        </p>
      </div>
      <iframe
        title="Kids agora"
        src="/prototype/kids-equipe?tela=lider-ao-vivo-desktop"
        className="h-[820px] w-full rounded-lg border bg-background"
      />
    </section>
  );
}
