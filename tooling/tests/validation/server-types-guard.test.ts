import { describe, expect, it } from 'bun:test';
import {
  getMisplacedDomainServices,
  getServerTypeDeclarations,
} from '../../validation/server-types-guard';

const SOURCE = `export interface CreateInput { id: string }
export type CreateResult = { id: string };
export class Create {
  run(input: CreateInput): CreateResult {
    type Local = string;
    const id: Local = input.id;
    return { id };
  }
}
`;

const INTERFACE_ONLY = 'export interface CreateInput { id: string }\n';

const declarationsIn = (paths: string[], source = INTERFACE_ONLY) =>
  getServerTypeDeclarations({
    files: paths.map((path) => ({ path, source })),
  });

describe('server types guard', () => {
  it('flags every interface and type alias in an application file', () => {
    const path =
      'apps/server/src/modules/core/application/church/create-church.ts';
    expect(declarationsIn([path], SOURCE)).toEqual([
      `${path}:1: interface CreateInput`,
      `${path}:2: type CreateResult`,
      `${path}:5: type Local`,
    ]);
  });

  it('flags a repository and every other checked folder', () => {
    const paths = [
      'apps/server/src/modules/core/infrastructure/repositories/drizzle-church.repository.ts',
      'apps/server/src/modules/core/infrastructure/mappers/church.mapper.ts',
      'apps/server/src/modules/core/api/controllers/church.controller.ts',
      'apps/server/src/modules/scheduling/domain/services/shift-splitter.ts',
      'apps/server/src/main/di/container.ts',
    ];
    expect(declarationsIn(paths)).toEqual(
      paths.map((path) => `${path}:1: interface CreateInput`),
    );
  });

  it('ignores contracts, entities, errors, .types.ts siblings, DTOs and unchecked paths', () => {
    expect(
      declarationsIn([
        'apps/server/src/modules/core/domain/contracts/application/create-church.ts',
        'apps/server/src/modules/core/domain/contracts/infrastructure/church.repository.ts',
        'apps/server/src/modules/core/domain/entities/church.ts',
        'apps/server/src/modules/core/domain/errors/church-errors.ts',
        'apps/server/src/modules/core/infrastructure/repositories/drizzle-church.repository.types.ts',
        'apps/server/src/modules/scheduling/domain/services/assignment-eligibility.types.ts',
        'apps/server/src/modules/core/api/dtos/church.dto.ts',
        'apps/server/src/modules/core/api/contracts/fastify-request.d.ts',
        'apps/server/src/modules/core/domain/recurrence.ts',
        'apps/server/src/scripts/seed.ts',
        'apps/server/tests/modules/core/application/church/create-church.test.ts',
        'apps/web/src/application/church/create-church.ts',
      ]),
    ).toEqual([]);
  });
});

describe('getMisplacedDomainServices', () => {
  it('reports domain rules outside a concept folder', () => {
    const file = (path: string) => ({ path, source: '' });

    expect(
      getMisplacedDomainServices({
        files: [
          file(
            'apps/server/src/modules/scheduling/domain/services/scheduling/shift-splitter.ts',
          ),
          file(
            'apps/server/src/modules/scheduling/domain/services/schedule-export/tree.ts',
          ),
          file('apps/server/src/modules/scheduling/domain/entities/shift.ts'),
        ],
      }),
    ).toEqual([
      'apps/server/src/modules/scheduling/domain/services/schedule-export/tree.ts: domain rules live in a concept folder (church-identity, invitations, notifications, planning, scheduling)',
    ]);
  });
});
