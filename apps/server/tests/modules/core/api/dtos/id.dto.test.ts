import { randomUUID } from 'node:crypto';
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  expectTypeOf,
  it,
} from 'vitest';
import { createFastify } from '@/main/fastify/setup';
import {
  idSchema,
  ministryIdSchema,
  ministryParamsSchema,
} from '@/modules/core/api/dtos/id.dto';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';

const V4_ID = '4b3e2a1c-7d6f-4e5a-9b8c-0d1e2f3a4b5c';
const NIL_ID = '00000000-0000-0000-0000-000000000000';
const WRONG_VERSION_ID = '4b3e2a1c-7d6f-9e5a-9b8c-0d1e2f3a4b5c';
const OK = 200;
const UNPROCESSABLE = 422;

describe('idSchema', () => {
  it.each([
    ['a v4 id', V4_ID],
    ['an upper-case v4 id', V4_ID.toUpperCase()],
    ['a generated id', randomUUID()],
    ['the nil UUID', NIL_ID],
  ])('accepts %s', (_label, id) => {
    expect(idSchema.safeParse(id)).toEqual({ success: true, data: id });
  });

  it.each([
    ['a non-hex string', 'not-a-uuid'],
    ['an id without dashes', '4b3e2a1c7d6f4e5a9b8c0d1e2f3a4b5c'],
    ['a truncated id', '4b3e2a1c-7d6f-4e5a-9b8c-0d1e2f3a4b5'],
    ['an empty string', ''],
    ['an id with version digit 0', '4b3e2a1c-7d6f-0e5a-9b8c-0d1e2f3a4b5c'],
    ['an id with version digit 9', '4b3e2a1c-7d6f-9e5a-9b8c-0d1e2f3a4b5c'],
    ['an id with variant digit 7', '4b3e2a1c-7d6f-4e5a-7b8c-0d1e2f3a4b5c'],
    ['an id with variant digit c', '4b3e2a1c-7d6f-4e5a-cb8c-0d1e2f3a4b5c'],
    ['an all-ones legacy fixture id', '11111111-1111-1111-1111-111111111111'],
  ])('refuses %s', (_label, id) => {
    expect(idSchema.safeParse(id).success).toBe(false);
  });
});

describe('branded id parameter schemas', () => {
  it('parses an id into its branded domain id', () => {
    const ministryId = ministryIdSchema.parse(V4_ID);

    expectTypeOf(ministryId).toEqualTypeOf<MinistryId>();
    expect(ministryId).toBe(V4_ID);
  });

  it('refuses a non-RFC id by the strict rule', () => {
    expect(ministryIdSchema.safeParse(WRONG_VERSION_ID).success).toBe(false);
  });

  describe('as route params', () => {
    let app: FastifyTypedInstance;

    beforeAll(async () => {
      app = await createFastify({
        locale: testLocale,
        errorReporter: testErrorReporter,
      });
      app.get(
        '/ministries/:ministryId',
        { schema: { params: ministryParamsSchema } },
        async (request) => {
          const { ministryId } = request.params;
          expectTypeOf(ministryId).toEqualTypeOf<MinistryId>();
          return { ministryId };
        },
      );
      await app.ready();
    });

    afterAll(async () => {
      await app.close();
    });

    it('hands the handler the branded id', async () => {
      const response = await app.inject({ url: `/ministries/${V4_ID}` });

      expect(response.statusCode).toBe(OK);
      expect(response.json()).toEqual({ ministryId: V4_ID });
    });

    it('answers 422 VALIDATION_ERROR for a non-RFC id', async () => {
      const response = await app.inject({
        url: `/ministries/${WRONG_VERSION_ID}`,
      });

      expect(response.statusCode).toBe(UNPROCESSABLE);
      expect(response.json()).toMatchObject({ error: 'VALIDATION_ERROR' });
    });
  });
});
