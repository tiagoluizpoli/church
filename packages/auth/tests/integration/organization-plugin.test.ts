import * as authSchema from '@church/db/schema/core/auth';
import * as organizationSchema from '@church/db/schema/core/organization';
import { eq, getTableColumns } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { beforeAll, describe, expect, it } from 'vitest';
import { createAuth } from '@/index';
import {
  organizationCreatorRole,
  organizationRoles,
} from '@/organization/roles';
import { clearDatabase, testDb } from '@/tests/setup';

interface DeclaredField {
  required?: boolean;
  /** The drizzle column, when it isn't called as the plugin calls the field. */
  fieldName?: string;
}

interface DeclaredModel {
  fields: Record<string, DeclaredField>;
}

interface DeclaredPluginOptions {
  roles?: Record<string, unknown>;
  creatorRole?: string;
  sendInvitationEmail?: unknown;
  allowUserToCreateOrganization?: boolean | ((user: never) => unknown);
}

interface OrganizationPluginShape {
  id: string;
  schema: Record<string, DeclaredModel>;
  options: DeclaredPluginOptions;
}

interface AuthUser {
  id: string;
}

interface AuthResponse {
  user: AuthUser;
  cookie: string;
}

interface SignUpInput {
  email: string;
}

interface CreatedOrganization {
  id: string;
}

interface CreatedMember {
  id: string;
}

interface OrganizationFixture {
  organizationId: string;
  candidateUserId: string;
  memberId: string;
  callerMemberId: string;
  callerCookie: string;
}

interface RequestOrganizationEndpointInput {
  path: string;
  body: Record<string, string>;
  cookie?: string;
}

interface AddMemberRequestBody {
  userId: string;
  organizationId: string;
  role: string;
}

interface AddMemberRequest {
  body: AddMemberRequestBody;
}

type AddMemberEndpoint = (input: AddMemberRequest) => Promise<unknown>;

interface CreateInvitationRequestBody {
  email: string;
  organizationId: string;
  role: string;
}

interface CreateInvitationRequest {
  headers: Headers;
  body: CreateInvitationRequestBody;
}

interface CreateInvitationBodySchema {
  parse: (body: unknown) => Record<string, unknown>;
}

type CreateInvitationEndpoint = ((
  input: CreateInvitationRequest,
) => Promise<unknown>) & { options: { body: CreateInvitationBodySchema } };

interface AcceptedInvitation {
  invitation: { status: string; inviterId: string | null };
  member: { userId: string; organizationId: string };
}

const drizzleTables: Record<string, PgTable> = {
  organization: organizationSchema.organization,
  member: organizationSchema.member,
  invitation: organizationSchema.invitation,
  session: authSchema.session,
};

// Better Auth narrows its generated server API to configured roles. This test
// intentionally exercises hostile transport input, which reaches the hook
// before persistence.
const auth = createAuth({ database: testDb });

const addMemberEndpoint = auth.api.addMember as unknown as AddMemberEndpoint;
const createInvitationEndpoint = auth.api
  .createInvitation as unknown as CreateInvitationEndpoint;

function getOrganizationPlugin(): OrganizationPluginShape {
  const plugin = auth.options.plugins?.find(
    (candidate) => candidate.id === 'organization',
  );
  if (!plugin) throw new Error('organization plugin is not enabled');
  return plugin as unknown as OrganizationPluginShape;
}

async function signUp({ email }: SignUpInput): Promise<AuthResponse> {
  const body = await auth.api.signUpEmail({
    body: {
      email,
      name: email,
      password: 'organization-role-password',
    },
  });
  if (!body.token) throw new Error('Auth fixture session token is missing.');
  const response = await auth.handler(
    new Request('http://localhost:3000/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: 'organization-role-password' }),
    }),
  );
  const cookie = response.headers.get('set-cookie')?.split(';')[0];
  if (!response.ok || !cookie)
    throw new Error('Auth fixture session cookie is missing.');
  return { user: body.user, cookie };
}

async function createOrganizationFixture(): Promise<OrganizationFixture> {
  const caller = await signUp({ email: 'caller@example.com' });
  const candidate = await signUp({ email: 'candidate@example.com' });
  const member = await signUp({ email: 'member@example.com' });
  const { adapter } = await auth.$context;
  const organization = await adapter.create<
    Record<string, unknown>,
    CreatedOrganization
  >({
    model: 'organization',
    data: { name: 'Role Test Church', slug: 'role-test-church' },
  });
  const callerMember = await adapter.create<
    Record<string, unknown>,
    CreatedMember
  >({
    model: 'member',
    data: {
      organizationId: organization.id,
      userId: caller.user.id,
      role: 'member',
    },
  });
  const existingMember = await adapter.create<
    Record<string, unknown>,
    CreatedMember
  >({
    model: 'member',
    data: {
      organizationId: organization.id,
      userId: member.user.id,
      role: 'member',
    },
  });
  return {
    organizationId: organization.id,
    candidateUserId: candidate.user.id,
    memberId: existingMember.id,
    callerMemberId: callerMember.id,
    callerCookie: caller.cookie,
  };
}

async function requestOrganizationEndpoint({
  path,
  body,
  cookie,
}: RequestOrganizationEndpointInput): Promise<Response> {
  return await auth.handler(
    new Request(`http://localhost:3000/api/auth/organization/${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
}

describe('organization plugin', () => {
  let fixture: OrganizationFixture;

  beforeAll(async () => {
    await clearDatabase();
    fixture = await createOrganizationFixture();
  });

  it('is enabled on the auth instance', () => {
    expect(getOrganizationPlugin().id).toBe('organization');
  });

  it('configures member as the only role', () => {
    expect(Object.keys(organizationRoles)).toEqual(['member']);
    expect(Object.keys(getOrganizationPlugin().options.roles ?? {})).toEqual([
      'member',
    ]);
  });

  it("makes an organization's creating user a plain member", () => {
    expect(organizationCreatorRole).toBe('member');
    expect(getOrganizationPlugin().options.creatorRole).toBe('member');
  });

  it("neither uses nor maps Better Auth's owner tier", () => {
    const { options } = getOrganizationPlugin();
    expect(options.roles).not.toHaveProperty('owner');
    expect(organizationRoles).not.toHaveProperty('owner');
    expect(options.creatorRole).not.toBe('owner');
  });

  it.each([
    'admin',
    'owner',
    'member,admin',
  ])('rejects %s through add-member', async (role) => {
    await expect(
      addMemberEndpoint({
        body: {
          userId: fixture.candidateUserId,
          organizationId: fixture.organizationId,
          role,
        },
      }),
    ).rejects.toThrow('Unknown organization role');
  });

  it.each([
    'owner',
    'admin,owner',
  ])('rejects %s through update-member-role', async (role) => {
    const response = await requestOrganizationEndpoint({
      path: 'update-member-role',
      cookie: fixture.callerCookie,
      body: {
        memberId: fixture.memberId,
        organizationId: fixture.organizationId,
        role,
      },
    });
    expect(response.status).toBe(404);
  });

  it.each([
    { memberId: 'member', role: 'admin' },
    { memberId: 'caller', role: 'admin' },
    { memberId: 'caller', role: 'owner' },
  ])('does not change the persisted $memberId role through update-member-role to $role', async ({
    memberId,
    role,
  }) => {
    const targetMemberId =
      memberId === 'caller' ? fixture.callerMemberId : fixture.memberId;
    const response = await requestOrganizationEndpoint({
      path: 'update-member-role',
      cookie: fixture.callerCookie,
      body: {
        memberId: targetMemberId,
        organizationId: fixture.organizationId,
        role,
      },
    });
    const [persistedMember] = await testDb
      .select({ role: organizationSchema.member.betterAuthRole })
      .from(organizationSchema.member)
      .where(eq(organizationSchema.member.id, targetMemberId));

    expect(response.status).toBe(404);
    expect(persistedMember?.role).toBe('member');
  });

  it.each([
    'member',
    'admin',
    'owner',
  ])('lets nobody invite as %s, not even through the trusted create-invitation API', async (role) => {
    await expect(
      createInvitationEndpoint({
        headers: new Headers({ cookie: fixture.callerCookie }),
        body: {
          email: 'invited@example.com',
          organizationId: fixture.organizationId,
          role,
        },
      }),
    ).rejects.toThrow(
      'You are not allowed to invite users to this organization',
    );
  });

  it('drops an inviterId sent in the invite body', () => {
    const body = createInvitationEndpoint.options.body.parse({
      email: 'invited@example.com',
      organizationId: fixture.organizationId,
      role: 'member',
      inviterId: fixture.candidateUserId,
    });

    expect(body).not.toHaveProperty('inviterId');
  });

  it('reads and accepts an invitation whose sender deleted their account', async () => {
    const invitee = await signUp({ email: 'departed-sender@example.com' });
    const invitationId = crypto.randomUUID();
    await testDb.insert(organizationSchema.invitation).values({
      id: invitationId,
      organizationId: fixture.organizationId,
      email: 'departed-sender@example.com',
      betterAuthRole: 'member',
      status: 'pending',
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      inviterId: null,
    });

    const accepted = (await auth.api.acceptInvitation({
      headers: new Headers({ cookie: invitee.cookie }),
      body: { invitationId },
    })) as unknown as AcceptedInvitation;

    expect(accepted.invitation).toMatchObject({
      status: 'accepted',
      inviterId: null,
    });
    expect(accepted.member).toMatchObject({
      userId: invitee.user.id,
      organizationId: fixture.organizationId,
    });
  });

  it('does not expose invite-member over HTTP', async () => {
    const response = await requestOrganizationEndpoint({
      path: 'invite-member',
      cookie: fixture.callerCookie,
      body: {
        email: 'invited@example.com',
        organizationId: fixture.organizationId,
        role: 'member',
      },
    });
    expect(response.status).toBe(404);
  });

  it('leaves the invitation mailer unset so the plugin sends nothing', () => {
    expect(getOrganizationPlugin().options.sendInvitationEmail).toBeUndefined();
  });

  it('does not expose organization creation over HTTP', () => {
    expect(getOrganizationPlugin().options.allowUserToCreateOrganization).toBe(
      false,
    );
  });

  it('backs every field the plugin declares with a drizzle column', () => {
    const { schema } = getOrganizationPlugin();

    for (const [modelName, model] of Object.entries(schema)) {
      const table = drizzleTables[modelName];
      expect(table, `no drizzle table for model "${modelName}"`).toBeDefined();
      if (!table) continue;

      const columns = getTableColumns(table);
      for (const [fieldName, field] of Object.entries(model.fields)) {
        const column = columns[field.fieldName ?? fieldName];
        expect(column, `${modelName}.${fieldName} is missing`).toBeDefined();
        expect(
          column?.notNull,
          `${modelName}.${fieldName} nullability mismatch`,
        ).toBe(field.required === true);
      }
    }
  });

  it('reads and writes its role through betterAuthRole', () => {
    const { schema } = getOrganizationPlugin();
    expect(schema.member?.fields.role?.fieldName).toBe('betterAuthRole');
    expect(schema.invitation?.fields.role?.fieldName).toBe('betterAuthRole');
  });

  it('declares no team tables while teams are disabled', () => {
    const { schema } = getOrganizationPlugin();
    expect(schema).not.toHaveProperty('team');
    expect(schema).not.toHaveProperty('teamMember');
    expect(schema.invitation?.fields).not.toHaveProperty('teamId');
  });
});
