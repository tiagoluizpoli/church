# Church Volunteer Scheduling Context

This context handles the scheduling, availability, and assignment of volunteers to roles within a church's events.

Every term people see on screen or in an email carries its Brazilian Portuguese word as `(pt-BR: …)`, and `UI:` names the English screen word wherever it differs from the term. Code stays English and uses the terms as written here. pt-BR copy uses the masculine generic (*Voluntário*, *escalado*).

## Language

**Person** (pt-BR: Pessoa):
A human the Church knows. Capacities stack on a Person: they log in as a User, belong to a Church as a Church Member, and may in addition lead a Ministry or be a ChurchAdmin. A Person may administer multiple Churches but may be a Volunteer in only one. Every Person has exactly one User.
_Avoid_: Individual, account, user (for the human)

**Account deletion** (pt-BR: Excluir minha conta):
A Person removing themselves from the whole platform. What belongs to them is deleted; what is a Church's record, such as past Assignments, Arrivals, Check-ins and Calls, is kept with them shown as "Conta excluída", and log entries keep their name until they are a year old. It takes effect at once after they confirm, and Children of a Family left with no Guardian are deleted with it. An Owner must hand ownership on first, and a Guardian with an open Check-in must wait for check-out. A Church whose only member is the Owner deleting their account is deleted with it, by the Platform Operator. Signing up again later makes a new Person.
_Avoid_: Account closure, deactivation, leaving (for a Church)

**Account photo** (pt-BR: Foto):
A picture a Person sets for themselves on "Minha conta", shown in place of their initials in every Church they belong to. It is deleted with their Account deletion.
_Avoid_: avatar (that is the circle that shows it), profile photo (it isn't part of a Volunteer profile, which belongs to one Church)

**User**:
A Person's login identity: what authenticates and signs in. It is never shown on screen.
_Avoid_: Account, Person (for the login), member

**Church** (pt-BR: Igreja):
The root tenant representing a distinct congregation or local church body.
_Avoid_: Organization, tenant, customer

**Church Settings** (pt-BR: Configurações da igreja):
The information a ChurchAdmin keeps about their Church, chiefly the identity it presents wherever it appears, in the app and in every communication: its name, Church Slug, logo, website, accent colour, Church Contacts, Social Links and Church Legal Profile. Only a ChurchAdmin may view or change it. The Church Timezone is not part of it.
_Avoid_: Church profile, organization settings, church config

**Church Identity** (pt-BR: Identidade da igreja):
The identity a ChurchAdmin keeps for their Church, which it presents wherever it appears, in the app and in every communication: its name, Church Slug, logo, website, accent colour, Church Contacts, Social Links and Church Legal Profile. Only a ChurchAdmin may view or change it. The Church Timezone is not part of it.
_Avoid_: Church Settings, Configurações da igreja, Church profile, organization settings, church config

**Church Slug** (pt-BR: Link da igreja):
The Church's short, unique handle used only in its web addresses. It is first derived from the name, and a ChurchAdmin may change it afterwards; renaming the Church never changes it. A slug a Church has given up stays reserved to that Church for good, so an old link can never lead to another Church. Words the platform keeps for its own pages (such as `app`, `login` or `invitations`) can never be a Church Slug. Lasting references such as printed codes use the Church itself, never its slug.
_Avoid_: Church URL, handle, subdomain

**Church Contact** (pt-BR: Contato):
One email address or phone number through which a Church can be reached, optionally labelled (such as the office or the pastor). A phone is either a mobile or a landline (pt-BR: celular or fixo) and may be marked as reachable on WhatsApp. A Church has any number of them, in the order the ChurchAdmin chooses, and each is private until the ChurchAdmin deliberately makes it public.
_Avoid_: Contact info, phone, email (for the concept)

**Social Link** (pt-BR: Rede social):
A link to one of the Church's presences on a supported social network, with an optional label. A Church may have several on the same network (the church's channel, the pastor's channel). Social Links are always public. A network that is not supported cannot be added.
_Avoid_: Social media, external link

**Contact Group** (pt-BR: Grupo de contatos; the field reads "Pessoa ou ministério"):
A named, ordered set of a Church's Church Contacts and Social Links that belong to one person or ministry, such as those of the pastor or of the worship ministry. A ChurchAdmin creates one by naming it on a Contact or Social Link, and it ceases to exist once nothing is in it. Whatever is in no Contact Group belongs to the Church itself and is shown first.
_Avoid_: Link Group, category, section

**Church Address** (pt-BR: Endereço):
One place where a Church is found, such as its main temple, an annex or an events hall, optionally labelled. A Church has any number of them, in the order the ChurchAdmin chooses, and each is public unless the ChurchAdmin makes it private. A TemplateTimeBlock or EventTimeBlock may name one as its place.
_Avoid_: Location, site, campus

**Main Address** (pt-BR: Endereço principal):
The one Church Address, among those a Church has, that stands for the Church as a whole: it is shown first and, with the Church's name, tells same-named Churches apart. Its neighbourhood and city stay visible even when it is private. A campus with its own leadership is a separate Church, not another Church Address.
_Avoid_: Headquarters, registered address, primary location

**Church Legal Profile** (pt-BR: Dados jurídicos):
The Church's legal identity: its legal name (razão social), as opposed to the name it is known by, and its registration document (in Brazil, the CNPJ). A registration document belongs to at most one Church. It is private unless the ChurchAdmin makes it public.
_Avoid_: Company data, fiscal data, tax info

**Public Church Profile** (pt-BR: Perfil público da igreja):
The sign-in-free, publicly reachable page of a Church that any visitor can read without signing in. It shows the Church's public identity (name, logo), public Church Contacts, public Church Legal Profile, Social Links, public Church Addresses, Church Programme, and upcoming Public Events; each section is hidden entirely when it has nothing public to show. Its URL is built from the Church Slug, and old slugs redirect to the current one forever. Only a ChurchAdmin can reach it from within the app; every visitor reaches it at `/{slug}` on the platform domain.
_Avoid_: Church landing page, church website, public page

**Platform Operator**:
The trusted actor that provisions Churches. It is a single User per environment, identified by configuration, that never holds Church Membership in any Church. It creates a Church and invites its first ChurchAdmin, sets prices and Terms, waives Bills and grants Courtesies.
_Avoid_: Superadmin, root user, system user

**Church Provisioning**:
The act of bringing a Church into existence: the Platform Operator atomically creates the Church and mints the Church Invitation that admits its first ChurchAdmin. It is the only origin of a Church; ordinary invite-only onboarding begins once that first ChurchAdmin has redeemed.
_Avoid_: Church signup, tenant creation, onboarding

**Owner** (pt-BR: Responsável):
The Access Role held by exactly one Church Member, which holds every management permission in its Church, including those of Modules added later. Serving permissions and a person's own come only with the automatic Access Roles (Volunteer, Member), so an Owner who doesn't serve isn't a Volunteer. The first ChurchAdmin admitted by Church Provisioning becomes the Owner. It is never granted or revoked: only the Owner hands it to another Church Member through an Ownership Transfer, and the previous Owner then becomes a ChurchAdmin. The Owner cannot leave the Church without handing it on; if the Owner is gone for good, the Platform Operator reassigns it.
_Avoid_: Super admin, main admin, account holder

**Ownership Transfer** (pt-BR: Transferência de responsável):
The Owner's request to hand the Owner role to another Church Member. It needs no acceptance, but it takes effect only after a waiting period (24 hours by default, a platform setting the Platform Operator controls), so that an Owner whose account was taken over can stop it. Until then the Owner keeps the role and can cancel. The Owner is told at once by email and Notification, the receiver by Notification, and both again when it takes effect or is cancelled. At most one is pending per Church.
_Avoid_: Ownership handover, transfer request, acceptance

**Module** (pt-BR: Módulo):
A part of the product that is turned on or off per Church as a whole, such as Volunteer Scheduling or Kids. A Module is either included, and so always on, or paid, and so on only while its Church pays for it. A Module that is off keeps its data, hidden, for a retention period the Platform Operator sets (12 months by default), and turning it on again in that time brings everything back; once the period ends, that Module's own data is deleted once, after two warnings to the Owner and Finance; what the calendar writes for it afterwards, while it stays off, is kept. Core data is never deleted this way. A Module with no record for a Church is off there. A Module turned off during a Running time block, any one of the Church and not only one of that Module's, stays on until none is running, for at most a day unless the Platform Operator sets another limit; until then the turn-off can be cancelled. Turning off a paid Module past its Trial takes effect when the month its Bill covers ends, at 00:00 on the 1st in the Church's time zone, and only then waits for a Running time block; it can be cancelled until it takes effect.
_Avoid_: Feature, plan, add-on, package

**Core** (pt-BR: Base):
The Modules every Church has at no charge, such as Church Settings and Church Members.
_Avoid_: Free plan, base plan

**Supporting Module** (pt-BR: Módulo de apoio):
A part of the product that only serves other Modules, such as notifications or email. It is never turned on, turned off or sold by itself, and it knows nothing about churches, so another application could use it unchanged.
_Avoid_: Core, shared module, infrastructure, plugin

**Member Range** (pt-BR: Faixa de membros):
The band of Church Member counts (for example, fewer than 500) that a Church falls into for a billing period and that sets the multiplier on each paid Module's price. Every Church Member counts, whether or not they serve; the highest count reached during the previous month decides the range for the Bill, so a change only reaches the next one. There are six ranges: up to 150, 151–500, 501–1,000, 1,001–2,000, 2,001–5,000 and over 5,000.
_Avoid_: Tier, plan size, seat count

**Price Table** (pt-BR: Tabela de preços):
The published, versioned prices per paid Module and Member Range; a change is announced 30 days ahead and reaches only Bills issued after it, and a Bill line keeps the price it was issued with.
_Avoid_: Price list, plan, pricing tier

**Finance** (pt-BR: Financeiro):
The Access Role of the Billing Module that lets a Church Member see prices and bills and manage how the Church pays.
_Avoid_: Billing admin, treasurer

**Bill** (pt-BR: Fatura):
What a Church owes for one calendar month of its paid Modules, issued at the start of that month and paid in advance: one line per paid Module at its price for the Church's Member Range, plus the pro-rated part of any Module that became chargeable during the previous month. It is due on the 10th, or nine days after it is issued if that is later.
_Avoid_: Invoice, charge, subscription

**Service Invoice** (pt-BR: Nota fiscal):
The electronic tax document (NFS-e) the company issues to a Bill's payer for one paid Bill, authorised by the city. A Bill above R$ 0 that was paid, on or after the day invoices opened, gets one; a waived Bill gets none. A Bill never has two live ones: a new one is issued only after the city refused or cancelled the last.
_Avoid_: Bill, receipt, invoice alone

**Trial** (pt-BR: Período de teste):
The first 30 days of a paid Module in a Church, at no charge, once per Module per Church. It starts when the Module is first turned on, keeps running if the Module is turned off, and then the Module becomes paid unless it is turned off: it is charged from the next day, pro-rated.
_Avoid_: Free period, demo

**Overdue** (pt-BR: Em atraso):
An unpaid Bill from 00:00 in the Church's time zone on the day after its clearing time: the due day, moved to Monday when it falls on a weekend, plus two business days (Monday to Friday, no holidays) for a payment made on time to reach us. A Bill reopened by a refund or a lost chargeback is overdue from the day we learn of it. It is never stored: Billing works it out, and a Bill of a deleted Church is never overdue.
_Avoid_: Late, past due, delinquent

**Grace Period** (pt-BR: Carência):
The days after a Bill's due date during which an unpaid Church keeps full use of its paid Modules while being reminded to pay, before the Billing Lock. It lasts 15 days unless the Platform Operator sets 15 to 60, and starts on the latest of the due day, the day its first charge was created (only for a payer it had by its due day; one saved later never moves it) and the day it was reopened, the due day winning a tie.
_Avoid_: Tolerance, overdue window

**Billing Profile** (pt-BR: Dados de cobrança):
Who a Church's Bills are made out to: a legal name, a CPF or CNPJ of any person or organisation, a billing email and an address, prefilled from the Church Legal Profile and Main Address. Only the Owner and Finance see or change it, and a change reaches only the next Bill; an issued Bill keeps the payer it was made out to. The same CPF or CNPJ may pay for several Churches, each with its own Bill. A Bill issued without one can't be paid until one is saved.
_Avoid_: Customer, payer, fiscal data

**Terms of Use** (pt-BR: Termos de uso):
The versioned agreement the Owner accepts for the whole Church, setting out how Bills, Trials, the Grace Period, the Billing Lock and retention work. No paid Module can be turned on until the current version is accepted; a new version is announced 30 days ahead and must be accepted again.
_Avoid_: Contract, EULA, policy

**Waiver** (pt-BR: Dispensa):
The Platform Operator's forgiving of one whole unpaid Bill after it was issued, for a stated reason, so the Church no longer owes it; a Bill is never partly waived. The Church sees the Bill as waived and is told, and when it was the last overdue Bill its Billing Lock ends. A waived Bill was never paid, so no invoice is issued for it.
_Avoid_: Credit, discount, write-off, refund

**Courtesy** (pt-BR: Cortesia):
A Church's use of its paid Modules free of charge, granted and ended only by the Platform Operator, for a stated reason and optionally until a set day: the last day it is in force, at least 30 days after it is set and late enough that the period holds the first instant of a month. A month is free when the Courtesy is in force at its first instant. While it lasts no Bills are issued, a paid Module turns on without starting a Trial, and the Terms of Use must still be accepted. It is decided before any Bill, where a Waiver forgives one already issued; it does not cancel a Bill already owed. When it ends, Bills start with the next month, announced 30 days ahead.
_Avoid_: Free plan, comp, discount, sponsorship

**Operator Action** (pt-BR: Ação do operador):
A record of one change the Platform Operator made, to a Church or to the platform's prices and Terms, such as provisioning a Church, a price, a Waiver or a Courtesy: who, when, which Church, what changed and the reason given. Records are never edited or removed. The Church sees the effect of the change but not the record or its reason.
_Avoid_: Admin log, operator note

**Billing Lock** (pt-BR: Bloqueio por inadimplência):
The state of a Church whose Bill is still unpaid after the Grace Period: its paid Modules become read-only, Core keeps working, no data is deleted, and it ends as soon as every overdue Bill is paid or waived. An unpaid Bill stays owed until it is paid or the Platform Operator waives it; turning Modules off does not cancel it, and no paid Module can be turned on while it lasts. Read-only means nothing new is started or changed, while what is already there can be seen and exported and a child already checked in can always go home. It never starts during a Running time block: it waits until none is running, for at most a day unless the Platform Operator sets another limit. A Church is never locked unless its last notice went out at least 3 days before: the Lock is asked only on the Lock date that notice named, and a last notice sent late moves it.
_Avoid_: Suspension, block, cancellation

**Module Setup** (pt-BR: Configuração do módulo):
The steps a Church takes in the app to get a Module ready, such as Rooms and Check-in points for Kids. It is self-serve and free, never blocks using the Module, and never moves its Trial.
_Avoid_: Module Onboarding, Implantação, installation, setup fee

**Serves a Module** (pt-BR: Atua no módulo):
A Ministry serves a Module when a ChurchAdmin says that Ministry does that Module's work, such as "this Ministry serves Kids". A Ministry may serve any number of Modules, or none, and a Module any number of Ministries. Each Module keeps the list of Ministries that serve it, and while the Module is on, the Ministry's page shows that Module's part, such as which of its Sectors are Kids Rooms. That part holds only what belongs to the Ministry's own things; everything else about the Module is set once for the Church. Volunteer Scheduling works the same way. A Module that no Ministry serves, such as a church-wide report, shows nothing on Ministry pages. A Ministry that stops serving while that Module still has work under way there is **Stopping** (pt-BR: Encerrando): nothing new starts, work under way finishes, and then it stops serving by itself unless a ChurchAdmin cancels the stop. A Stopping Ministry may still adjust its blocks in Events it already serves, but enters no new one. A Ministry that stops serving keeps its part of the Module, hidden, for when it serves again. Every Ministry has Volunteer Scheduling's part, archived ones included, and a new Ministry serves Volunteer Scheduling. That part carries the Ministry's `defaultDirection` (all-out by default; all-in is retained but dormant, with no UI toggle), which decides, when the Cycle is opened, what a source-linked EventTimeBlock with no UsualSetup entry gets: all-out excludes it, all-in includes it as one whole-block Shift with no requirements. An explicit UsualSetup entry always wins, a source-less EventTimeBlock is never auto-seeded, and the leader's manual per-EventTimeBlock choices override either. `defaultDirection` is not a template concept.
_Avoid_: Uses a Module, Module enabled for a Ministry, ministry module

**Serves a block** (pt-BR: Atua no horário):
A Ministry serves a block when it works at that time: usually, for a TemplateTimeBlock ("Kids serves the Sunday 10:30 and 18:30"), and actually, for one EventTimeBlock. It is a Core fact about the Ministry, read by every Module that runs on Events (Volunteer Scheduling, Kids). Opening a Cycle copies the usual blocks onto its Events, and the Ministry's leader or a ChurchAdmin may change it per EventTimeBlock afterwards, such as turning it on for an Event added by hand. It shows only for a Ministry that serves at least one Module that runs on Events, inside that Module's settings of the Ministry, beside what the Module adds to it (Volunteer Scheduling: Shift split and headcounts). It stays one fact: with two such Modules, both show and change the same answer.
_Avoid_: opted into (as a Core term), included, participates

**Prep time** (pt-BR: Tempo de preparo):
How long before a block a Ministry starts working for it in one Module, such as Kids opening check-in or projection setting up slides. Each Module keeps its own value in its part of each Ministry, 0 minutes by default and back to 0 after a retention deletion of that Module, so a Ministry that serves two Modules may have two. In Volunteer Scheduling a ChurchAdmin sets it for any Ministry and a Ministry leader for their own, while only a ChurchAdmin says whether the Ministry serves the Module. There it moves the arrival time shown on the Ministry's first Shift in a block; the Shift itself still starts with the block.
_Avoid_: lead time, buffer, setup time

**Wrap-up time** (pt-BR: Tempo de encerramento):
How long after a block, or after the Ministry's last Shift in it, a Ministry keeps working in one Module, such as checking children out or turning gear off. Kept and set like Prep time, per Module and Ministry, 0 by default and after a retention deletion. It extends the Ministry's last Shift only for clash warnings: it warns and never blocks.
_Avoid_: buffer, teardown

**Running time block** (pt-BR: Horário em andamento):
An EventTimeBlock that isn't cancelled, nor its Event, from the earliest Prep time to the latest Wrap-up time of the Ministries serving it, or from its own start to its own end when none does. Any block of the Church counts, whichever Module it matters to, hidden ones and those of a Draft Cycle included. Prep and Wrap-up time come only from Modules that are on.
_Avoid_: live block, active block, current service

**Church Membership**:
The Scoped Membership that makes a Person a Church Member. It says that they belong to the Church, not what they manage there, which comes from the Access Roles they hold, and it is independent of whether the Person is a Volunteer. Only a ChurchAdmin makes a Church Member a ChurchAdmin or takes that away again. Nobody can do either to the Owner, so a Church always has somebody who manages it.
_Avoid_: Organization membership, tenant membership

**Church Member** (pt-BR: Membro):
A Person associated with a Church through Church Membership: anyone registered in the Church, whether or not formally received into it (baptism is not implied). Volunteer participation and authority are additive to this base relationship.
_Avoid_: Organization member, tenant member

**Church Invitation** (pt-BR: Convite para a igreja):
An email-addressed invitation for a person outside a Church to become a Church Member, creating or connecting their User identity as needed. Accepting it gives them Church Membership (a `member` invitation) and, when the invitation offers it, the Admin Access Role too (an `admin` one); only a ChurchAdmin may invite at `admin`. A person has at most one pending Church Invitation per Church: inviting them as admin while a `member` one is pending raises that one to `admin`, keeping any Ministry Invitation paired with it. Only a ChurchAdmin acts on an `admin` one: a Ministry leader's Ministry Invitation pairs with it as it is, never extends, re-sends or revokes it, and is refused while it has expired.
_Avoid_: Sign-up link, magic link, organization invitation

**Ministry Invitation** (pt-BR: Convite para o ministério):
A targeted invitation to join one Ministry, granting a Ministry Membership at a stated Ministry Access Level together with a set of Roles; at `volunteer` level it names at least one Role. It is paired with a Church Invitation, for a person who is not yet a Church Member: the two are minted as a pair and accepted together. An existing Church Member is added directly instead (see Ministry Membership), with one exception: a Church Member who is an active Volunteer in another Church cannot be added, so they get an unpaired Ministry Invitation, told by Notification, and accepting it starts their Volunteer Transfer. A ChurchAdmin may issue one for any Ministry in their Church; a Ministry leader may issue one for their own Ministry only and may grant only the `volunteer` Ministry Access Level. It is never a shareable link. A person has at most one pending Ministry Invitation per Ministry; a fresh one is refused while it is pending, even if expired, and is resent instead. Whoever may issue an invitation may resend or revoke it. A revoked invitation is kept, with who revoked it, when, and why (by hand; because its Ministry was archived, which revokes every pending invitation to it; or replaced by direct add, for the unpaired invitations to existing Church Members that direct add replaced at rollout). Revoking the last pending Ministry Invitation paired with a Church Invitation revokes that Church Invitation too, unless a Ministry leader revokes it and the Church Invitation grants `admin`: that one stays pending.
_Avoid_: Church Invitation, invite link, invite token

**Active Church**:
The Church selected as the current scope of an authenticated session. Every protected operation is evaluated within it, and a Person may switch only among Churches where they hold Church Membership.
_Avoid_: Active organization, current tenant

**Scoped Membership**:
An association that places a Person in one domain scope, such as a Church or a Ministry. It carries no permissions itself: an automatic Access Role follows it (Member, Volunteer), and a granted one counts in that scope only while the person has it.
_Avoid_: Global role, system role

**Access Role** (pt-BR: Perfil de acesso):
A bundle of permissions, defined by the platform and owned by one Module, that a Church Member holds at a scope: their Church, or one Ministry in it. Other Modules may add their own permissions to it, and a Module's permissions count only while it is on. A person may hold any number of them, and their permissions add up. Most are granted by a person; automatic ones (Member, Volunteer) come and go with the fact they follow and are never granted or revoked by hand. Churches assign Access Roles, never invent them. It never describes the functions a Volunteer performs; that is a Role.
_Avoid_: Role, Access Level, permission group, custom role

**Access Level**:
The short name a screen gives a person's access in one scope: `admin` or `member` in a Church, `leader` or `volunteer` in a Ministry. It is read from the Access Roles the person holds and never kept on the Scoped Membership; an invitation names the one it offers. Access Levels are scope-specific and do not describe the functions a Volunteer performs.
_Avoid_: Role, permission flag

**Ministry** (pt-BR: Ministério):
A high-level department or service area within a Church (e.g., "Kids Ministry", "Worship Ministry"). Only a ChurchAdmin creates, renames, or archives a Ministry; it is archived, never deleted, and cannot be archived while it still takes part in an Event that is not yet past. Taking part means serving at least one live EventTimeBlock: a "Não serve" participation (no block included) and a cancelled Event or block do not count.
_Avoid_: Department, group

**Ministry Membership**:
The Scoped Membership that places a Volunteer in one Ministry. It carries the Volunteer’s Ministry Roles. Leading the Ministry is an Access Role, Ministry Leader, granted for that Ministry: it needs an active Ministry Membership there and ends with it. A Church Member gets one by being **added** (pt-BR: Adicionar ao ministério), at once and with no acceptance step, by whoever may issue a Ministry Invitation for that Ministry, under the same limits: a ChurchAdmin adds any Church Member, themselves included, to any Ministry at either level; a Ministry leader adds Church Members to their own Ministry at `volunteer` level only; at `volunteer` level the add names at least one Role. The added person is told by Notification unless they added themselves. An add by someone else has an **Undo window**, and its Notification is held until it ends: until then, only the person who made the add can take it back, which deletes the membership, its Roles and the Volunteer profile the add created, so the person is back where they were and never told; after it, the way back is ending the membership. A Church Member who is an active Volunteer in another Church cannot be added until they make a Volunteer Transfer; they are invited instead (see Ministry Invitation). Only a ChurchAdmin changes a member's Ministry Access Level, except that a leader may drop their own leadership. A ChurchAdmin may change the Roles of any Ministry Membership or end it; a Ministry leader may change the Roles of the `volunteer`-level members of their own Ministry and their own, and may end only `volunteer`-level memberships there. Ending a membership can carry an optional message. The person is told when someone else ends their membership or changes their Ministry Access Level; a change to their Roles sends nothing. A `volunteer`-level membership always keeps at least one active Role: a Role edit or a demotion that would leave it with none, or only archived ones, is refused. A Role cannot be taken away, nor the membership ended, while an Assignment in that Ministry on an Event not yet past still depends on it. An ended membership is kept with its Roles as history; rejoining is a new add, creating a fresh membership.
_Avoid_: Organization team membership, ministry volunteer

**Ministry Access Level**:
The Access Level of a person with a Ministry Membership: `leader` (pt-BR: Líder) when they hold the Ministry Leader Access Role for that Ministry, `volunteer` (pt-BR: Voluntário) otherwise. It applies only within that Ministry. A `leader` may hold no Roles, leading without serving, but is still a Volunteer of that Church, so a Person leads Ministries only in the one Church where they volunteer.
_Avoid_: System role, global role

**Team** (pt-BR: Equipe):
A specific group of Volunteers within a Ministry (e.g., "Acoustic Team", "Media Team").
_Avoid_: Sub-group, crew

**Team Membership**:
The Scoped Membership assigned by an authorized leader to associate a Ministry Volunteer with one Team. Its level is `member` or `leader`; it has no invitation or acceptance lifecycle.
_Avoid_: Organization team membership

**TeamLeader** (pt-BR: Líder de equipe):
A Volunteer whose Team Membership has the `leader` level. A Volunteer may lead multiple Teams without gaining authority over the rest of the Ministry.
_Avoid_: Sub-leader, deputy

**Role** (pt-BR: Função):
A function a Volunteer is able to perform within one Ministry (e.g., "Vocalist", "Guitarist", "Teacher", "Usher", or "Sound Technician") — a qualification, not where the Volunteer stands; that is the Sector. Each Role belongs to exactly one Ministry and may support scheduling, communication, training, and other Ministry workflows. A ChurchAdmin may manage the Roles of any Ministry; a Ministry leader may manage the Roles of their own Ministry, since the leader is the one who knows what the Ministry needs. A Role is archived, never deleted: archiving hides it from new use but keeps the qualifications and history that name it, and a rename shows through history.
_Avoid_: Permission, access level, system role, job

**Sector** (pt-BR: Setor):
A named spot or duty within one Ministry where its Volunteers are placed for a Shift (e.g., "Babies Room", "Main Door", "Visitor Reception", "Templo", "Stage"). Each Sector belongs to exactly one Ministry and is registered once, then reused Cycle after Cycle; every Ministry that sets a headcount has at least one. Nobody belongs to a Sector: which Volunteers may serve there follows from their Roles alone. A ChurchAdmin may manage the Sectors of any Ministry; a Ministry leader may manage the Sectors of their own Ministry. A Sector is archived, never deleted, and a rename shows through history. Neither a Sector nor a Role can be archived while an upcoming ShiftRequirement or the Ministry's UsualSetup still uses it. As for a Ministry, a cancelled Event or block does not count.
_Avoid_: Team, post, station, position, place, area

**Volunteer** (pt-BR: Voluntário):
A Church Member who participates in one or more Ministries and may serve in one or more Roles. A Person may have only one **active** Volunteer profile, even when that Person administers multiple Churches. Earlier participation in another Church survives as a Retired Volunteer Profile.
_Avoid_: User, member, worker

**Retired Volunteer Profile**:
The Volunteer profile a Person held in a Church they have transferred away from. It is never deleted, except by Account deletion (its Person's, or its Church's when the Church is deleted with its only member), and never re-attributed to another Church: it keeps its original Church and carries the Assignments, Ministry Memberships, and AvailabilityCheck history served under it, so past service always reads as service to the Church it was given to, until a retention deletion of Volunteer Scheduling in that Church: its Assignments then go with the Church's other Scheduling data. It grants no participation — a retired profile receives no Assignments and answers no AvailabilityCheck. A Person may hold many retired profiles but only one active one.
_Avoid_: Inactive volunteer, archived volunteer, old profile

**Volunteer Transfer** (pt-BR: Transferência de voluntário):
The self-directed move of a Person's Volunteer participation from one Church to another. It retires the Volunteer profile in the former Church and creates a new one in the destination, ending the Person's Ministry Memberships and withdrawing future Assignments in the former Church while preserving historical service and audit attribution. Nothing carries across: the new profile is born fresh, without the former Church's notes or status. Church Membership is independent and is not ended by a Volunteer Transfer. The former Church cannot prevent the move.
_Avoid_: Volunteer reassignment, Church-approved transfer

**Event** (pt-BR: Evento):
A scheduled gathering owned by the Church (e.g., "Sunday Service" or a multi-day retreat). An Event belongs to exactly one Cycle and may span one day or several. Its start and end are always Instants, given to it rather than implied by any kind of Event, and it holds at least one EventTimeBlock, every one within its bounds; a manually added Event starts with one EventTimeBlock covering the whole Event, which may be kept or replaced by finer ones (a retreat may be one block or one per session). It belongs to the CalendarDay its start falls on, so a gathering running from 22:00 Friday to 01:00 Saturday is a Friday Event. Many Ministries participate in a single Event; the Event itself is not owned by any one Ministry. Its lifecycle is `draft → scheduled` (its Cycle opened) `→ cancelled` (pt-BR: Cancelado) / `→ past`. Once its Cycle is opened, a ChurchAdmin may still **move** it (a new start, same duration, its EventTimeBlocks and Shifts moving with it) or **cancel** it, until it starts; a cancellation is final (no reopening), and the Event stays visible as cancelled. A ChurchAdmin may instead make a cancelled Event **hidden** (UI: Hide cancelled event · pt-BR: Ocultar evento cancelado), when cancelling or at any time afterwards, and show it again just as freely (UI: Show cancelled event · pt-BR: Mostrar evento cancelado). Hidden qualifies the cancelled state rather than replacing it. A hidden Event, with every EventTimeBlock in it, is out of sight for everyone, Volunteers, leaders and the public alike, except ChurchAdmins planning the Cycle, who still see it marked hidden. Every Notification about it, already sent ones included, names it only by its day and start time, never by its title. A ChurchAdmin may also **edit** it until it ends, a running Event included: new bounds and a new set of EventTimeBlocks, where a kept block keeps its Shifts, Assignments, Unavailable Shifts and open Swap requests, a new one is added and an unstaffed one left out is cancelled (a staffed one is cancelled only through cancel). An edit never moves the past: an ended Shift keeps its times, a running one keeps its start while its end follows its block, and a Shift still to come keeps its share of the block's part still to come. Any Assignment the new times would double-book is withdrawn, as in a move. An Event is never "published" — publishing is per Schedule, not per Event.
_Avoid_: Gathering, service

## Time

Three kinds of time exist in this context, and every date bug so far has come from confusing them. They meet in one direction only: **TimeOfDay + CalendarDay + Church Timezone → Instant**. An Instant may be read back as a CalendarDay, but only through the Church Timezone.

**Instant**:
A single absolute moment, the same moment for every observer. Everything a Volunteer physically shows up for is an Instant — Event start and end, EventTimeBlock and Shift bounds — as is every audited moment.
_Avoid_: Timestamp, datetime, UTC time, date

**CalendarDay**:
A labelled day such as `2027-01-04`, carrying no time and no offset. It is never a point on the timeline, so it compares only to another CalendarDay: an Instant must be converted through the Church Timezone before it can meet one. Cycle bounds are CalendarDays, as is the planning grid a leader arranges Events on.
_Avoid_: Date, day key, local date

**TimeOfDay**:
A wall-clock time such as `10:30`, naming an hour and minute with no day and no offset, and therefore no position on the timeline. It is what an EventTemplate's TemplateTimeBlocks are authored in, before any date exists.
_Avoid_: Time, local time, clock time

**Church Timezone** (pt-BR: Fuso horário da igreja):
The single IANA timezone name a Church keeps time in, and the only lens under which an Instant and a CalendarDay may be compared. There is no viewer's day and no viewer's clock in this context: every CalendarDay, every displayed time, and every grouping resolves in the Church Timezone, wherever the viewer happens to be.
_Avoid_: Local timezone, user timezone, home timezone, offset

## Planning Lifecycle

**Cycle** (pt-BR: Ciclo):
A church-scoped planning window over an arbitrary **CalendarDay** range (a week, a month, a quarter — presets are UI sugar over `startDate`/`endDate`). Boundaries are CalendarDays, never a TimeOfDay and never Instants, so they carry no offset of their own, and both are included: a 12–25 October Cycle covers the 25th. It is the aggregate a ChurchAdmin drafts and then opens for the Ministries: **Open the Cycle** (UI: Open Cycle · pt-BR: Abrir ciclo); it parents the Events planned within it. Its states are **Draft · Open · Past** (pt-BR: Rascunho · Aberto · Encerrado). While draft it may be renamed, have its dates changed (never so that one of its Events falls outside), or be deleted with its Events. Opening needs at least one Event and cannot be undone; it pre-fills each Ministry from its UsualSetup (and, for blocks with no entry, its `defaultDirection`, which is all-out today), leaving every Ministry free to opt in while preparing. Cycle date ranges for a Church must not overlap, though gaps between Cycles are allowed. An Event belongs to the Cycle containing the CalendarDay its start Instant falls on in the Church Timezone, and may leak past that Cycle's last day into later ones.
_Avoid_: PlanningCycle, lock, Month, MonthlyPlan, schedule, send, sent

**EventTemplate** (UI: Event template · pt-BR: Modelo de evento):
A church-owned, ChurchAdmin-configured blueprint for recurring single-day gatherings (services or any regular non-service gathering), falling on the CalendarDays its Recurrence names. Holds ordered TemplateTimeBlocks. Applying it to a Cycle creates one Event per CalendarDay in the Cycle that its Recurrence names, with one EventTimeBlock per TemplateTimeBlock — the point at which the template's TimeOfDay values become Instants. Multi-day and one-off dynamic Events are created manually, not from a template. Only a ChurchAdmin manages EventTemplates; a template's name is unique in its Church and it holds at least one TemplateTimeBlock. Several templates may fall on the same CalendarDay. Changing or deleting a template reaches only later applications; Events already generated from it are their own copies and stay as they are.
_Avoid_: ServiceTemplate, WeekdayTemplate, RecurringEvent

**Recurrence** (pt-BR: Recorrência):
The rule naming which CalendarDays an EventTemplate falls on. It is either **weekly**, on one or more weekdays, or **monthly**, on a list of entries that may mix kinds: an ordinal of a weekday (1st to 5th, or last, such as "1st Sunday" or "last Friday"), a day of the month (such as the 15th), or the last day of the month. Monthly entries count against the calendar month, never the Cycle, so a Cycle starting mid-month still gets the month's 1st Sunday only if it contains it. An entry naming a day a month lacks (a 5th Sunday, the 31st in April) names nothing that month; it never moves to another day. Several entries naming the same day still name it once. Every-other-week patterns and one-off exceptions to a Recurrence do not exist; a single unwanted Event is deleted or cancelled instead.
_Avoid_: Frequency, Repeat, Schedule, Pattern

**Template Precedence** (pt-BR: Prioridade):
A ChurchAdmin's answer to two EventTemplates colliding: both fall on some CalendarDay and some of their TemplateTimeBlocks overlap in time there. It is asked when either template is saved into the collision, recorded once per pair, and says either that both are kept or which one wins. It applies only when the winner is applied together with the loser: a loser applied alone gets all its blocks. On a day the winner falls on, each of the loser's TemplateTimeBlocks that overlaps one of the winner's is not generated; its other blocks still are, and a loser left with no block makes no Event that day. Whether a winner falls on a day is judged by its Recurrence alone, so a template beaten by one that is itself beaten stays beaten. It only shapes later applications: Events already in a Cycle are never removed by it. Deleting either template removes it.
_Avoid_: Priority, Override, Supersede rule, Conflict

**TemplateTimeBlock** (UI: Time block · pt-BR: Horário):
One labelled `{ label, startTime, endTime }` entry within an EventTemplate, carrying a stable identity. Its bounds are TimeOfDay values, so it names an hour and not a moment; an end earlier than its start means the block crosses midnight and resolves onto the following CalendarDay. Generating an Event copies each TemplateTimeBlock into an EventTimeBlock that records which TemplateTimeBlock it came from. That link is the hinge a UsualSetup matches on to auto-seed inclusions, so it survives edits: relabelling or retiming a TemplateTimeBlock, or moving its template to another weekday, keeps its identity. Removing a TemplateTimeBlock removes every UsualSetup entry for it. Labels are unique within a template. A ChurchAdmin may mark a TemplateTimeBlock public, which makes it a Regular Activity, and may give it a place, either one of the Church's Church Addresses or a free-text description; a block given no place has none. Events generated from it copy both, like its label and times.
_Avoid_: TimeBlock (bare), period, shift, slot

**Regular Activity** (pt-BR: Atividade regular):
One thing a Church regularly does, as the public sees it: a weekday, a starting TimeOfDay, a label and, when one was given, a place. It is never written on its own; it is read live from a public TemplateTimeBlock, so changing or removing that block changes or removes it. Unlike an Event it has no date; it carries its template's Recurrence instead ("Todo domingo", "1º e 3º domingo do mês", "Dia 15 de cada mês").
_Avoid_: Service time, schedule, recurring event

**Church Programme** (pt-BR: Programação):
All of a Church's Regular Activities together: first those falling on weekdays, ordered by weekday from Sunday, then by starting time, weekly before monthly; then those falling on days of the month, ordered by day, then by starting time. An activity whose Recurrence mixes entries sits by its first entry. It answers "when does this church meet?", while Public Events answer "what is coming next?".
_Avoid_: Schedule, agenda, calendar

**UsualSetup** (UI: When this ministry serves · pt-BR: Quando este ministério serve):
A per-Ministry standing rule declaring which EventTemplate TemplateTimeBlocks that Ministry is always on (e.g. "Projection serves every Sunday block, Wednesday night"). Per TemplateTimeBlock it records: whether the Ministry serves it (a Core fact; no answer means never set up, which differs from no), how the Ministry splits it into Shifts, and the headcount per Shift (per Sector and Role), both kept only for a block it serves. Applying EventTemplates only creates calendar copies. The definitive pre-fill happens when the Cycle goes Draft to Open: inside the transaction that opens it, the latest setup and the Ministry's `defaultDirection` decide which Event blocks the Ministry serves (Core's Serves a block) and seed the Shifts and ShiftRequirements in its MinistryParticipation, which the leader then confirms and tweaks. Opening refuses a Cycle whose Draft Events already hold staffing. Templates apply only to a Draft Cycle. Once it is open, Events are added by hand, and each Ministry's leader opts into their blocks while preparing. Bound to templates through the TemplateTimeBlock each EventTimeBlock came from. It is a pre-fill helper only. The Ministry's `defaultDirection` is a separate ministry-wide setting, not part of the setup; it only decides blocks the setup has no entry for. A TemplateTimeBlock the Ministry serves names at least one headcount; a (Sector, Role) pair it leaves out is not needed. A ChurchAdmin or the Ministry's leader maintains it in the Ministry's Configurações, while the Ministry serves Volunteer Scheduling or is Stopping; once it stopped, saving is refused and what was set up is kept. A save made before the Cycle is opened takes effect when it is opened, while a later save never reseeds an already-open Cycle, which keeps what it was seeded with.
_Avoid_: MinistryServingProfile, StandingInvolvement, MinistryDefault, profile

**MinistryParticipation**:
A single Ministry's preparation of an Event in an open Cycle — the set of EventTimeBlocks that Ministry is **opted into** (read from Core's Serves a block for the Ministry and the Event's blocks, which the participation does not store; a block the Ministry does not serve is not opted into), its per-EventTimeBlock staffing, and its stage. One per (Ministry, Event). Its stages, with the leader's action that enters each:

| Stage | Action (EN · pt-BR) | Status (EN · pt-BR) |
|---|---|---|
| preparing | Prepare · Preparar | Preparing · Em preparação |
| availability requested | Ask for availability · Pedir disponibilidade | Availability requested · Disponibilidade solicitada |
| assigning | Assign · Montar escala | Assigning · Montando escala |
| published | Publish · Publicar escala | Published · Escala publicada |

A Ministry moves its MinistryParticipations through these stages one Schedule at a time: it asks for availability, assigns and publishes the whole Schedule together, independently of other Ministries on the same Events. A leader may assign at any time, even before asking for availability, since they may already know someone can serve; an Assignment made then leaves the stage preparing. The first Assignment made while availability is requested moves it to assigning, and answers are still accepted afterwards. The blocks it is opted into are Core's Serves a block, not stored in the participation: they default to nothing and are seeded from the Ministry's UsualSetup when the Cycle is opened; the leader confirms them and opts into one-off blocks for dynamic Events. This is where per-Ministry scheduling state lives, since the Event is church-owned.
_Avoid_: Tailoring, Rostering, Participation, involvement, ministry event

**Schedule** (pt-BR: Escala):
One Ministry's part of one open Cycle: its MinistryParticipations in that Cycle taken together. It is the unit a Ministry prepares, asks availability for, assigns and publishes, and it shows as one row with its stage on the Schedules list ("Kids · Outubro 2026"). Every current member of a Ministry sees its published Schedules, with or without an Assignment and however late they joined (ADR-0020). In pt-BR *escala* also names an Assignment, so a Schedule is always qualified: *Escala do Kids · Outubro 2026*, *Escalas dos ministérios*.
_Avoid_: Ministry-cycle, roster, rota

**Event group** (UI: a group of the exported Schedule · pt-BR: grupo da escala exportada):
A named set of Events that a Ministry's exported Schedule shows together (e.g. "Domingos", "Quartas", "Outros"). A Ministry has none until its leader or a ChurchAdmin sets them up, in "Escala exportada" of the Ministry's Configurações, under the same rule as the UsualSetup; without them the export is one plain list. A group is defined by the EventTemplates it holds, each EventTemplate in at most one of the Ministry's groups; once groups exist, a catch-all group, always last, gathers every other Event, including those added by hand or whose EventTemplate was deleted. It only arranges the export and changes nothing about the Events or the Schedule. The export shows the group's own name, not this term.
_Avoid_: Block, section

**EventTimeBlock** (UI: Time block · pt-BR: Horário):
A church-level block of time within an Event — a shared service block (e.g. the 10:30 service) or an overall span — that Ministries opt into or out of. Its bounds are Instants. It is the same for every Ministry; per-Ministry subdivision happens below it in Shifts. Once the Cycle is opened, a single EventTimeBlock may be moved (same duration, its Shifts moving with it, the Event's bounds stretching to hold it) or cancelled on its own, until it starts. A cancelled EventTimeBlock stays visible as cancelled unless a ChurchAdmin makes it **hidden** on its own (UI: Hide cancelled time block · pt-BR: Ocultar horário cancelado), just as a cancelled Event may be hidden. An **edit** of its Event may still retime it until the Event ends. A ChurchAdmin may mark an EventTimeBlock public, until it starts; an Event is a **Public Event** while at least one of its EventTimeBlocks is. A Public Event is seen only once its Cycle is opened, stays seen as cancelled when it, or every public EventTimeBlock in it, is cancelled, unless what was cancelled is hidden, and drops out of sight once past. Every move of a public EventTimeBlock after the Cycle is opened is kept, so the public can follow how it was rescheduled.
_Avoid_: TimeSlot, slot, period

**Shift** (pt-BR: Turno):
A Ministry's subdivision of an EventTimeBlock inside its MinistryParticipation — the actual piece it staffs, bounded by Instants. Two Ministries may split the same EventTimeBlock differently (projection 2×4h, kids 4×2h). Default is one Shift equal to the whole EventTimeBlock (no split). A Shift must lie entirely within its parent EventTimeBlock's bounds — enforced as a domain invariant and by the creation form. Shifts are created either by dividing the EventTimeBlock into N equal parts or by setting times manually (unequal parts allowed). ShiftRequirements, Assignments, and UnavailableShifts all attach to a Shift, not the EventTimeBlock. A Shift with no ShiftRequirement is an anomaly, not a way to say "nobody needed": it is flagged, and the Ministry cannot ask for availability until it is fixed. A Ministry that needs nobody for a Shift removes the Shift or opts out of the EventTimeBlock.
_Avoid_: Sub-slot, slot, block, period

**ShiftRequirement** (UI: People needed · pt-BR: Pessoas necessárias):
The staffing need for one Role at one Sector within a **Shift**, owned by one MinistryParticipation (e.g., Babies Room: Teacher ×1, Helper ×3). The Sector is always present. Its headcount is **people needed**, shown against progress as "3 of 5 assigned" (pt-BR: "3 de 5 escalados"). It is at least one: a Role not needed at a Sector has no ShiftRequirement, which the screens show as 0. It cannot drop below the Volunteers already assigned to it.
_Avoid_: SlotRequirement, staffing need, requirement

**Assignment** (pt-BR: Escala):
The placement of a Volunteer into exactly one ShiftRequirement — a Role at a Sector within a **Shift** — scoped to a MinistryParticipation. In pt-BR it shares *escala* with Schedule, so it is always qualified by its day and time (*Escala de dom 12 out · 10:30*); the verb is *escalar*, a placed Volunteer is *escalado*, and *Minha escala* (UI: My schedule) gathers a Volunteer's Assignments. One Assignment per Volunteer per Shift, and never two Assignments for one Volunteer whose Shifts overlap, in any Ministry (no double-booking): the first Ministry to assign someone holds them for that time. When a ChurchAdmin moves an Event or EventTimeBlock so that someone would be double-booked, that person's Assignment on the moved one is withdrawn. Cancelling an Event or EventTimeBlock cancels its Assignments, which the Volunteer still sees as cancelled until their Shift would have started, unless the cancelled Event or EventTimeBlock is hidden. A Volunteer sees their Assignments only once the Schedule is published, and does not confirm or decline them: a published Assignment means they serve. Assignments can be added, moved or removed, before or after publishing, until their Shift starts; from then on they are fixed, except that an **edit** of a running Event may stretch a running Shift's end and so withdraw its Assignment when that end would double-book its Volunteer.
_Avoid_: Booking, scheduling, escalação (pt-BR)

**Swap request** (pt-BR: Pedido de troca):
A Volunteer's request to be taken off one of their published Assignments whose Shift has not started. It carries a required reason of at least 10 characters, seen only by the Ministry's leaders and ChurchAdmins, and no suggested replacement: finding who takes the spot is the leader's work. Raising it alerts the Ministry's leaders, or every ChurchAdmin when the Ministry has no leader. The Assignment stays until the leader changes it: a request never removes anyone by itself. One open request per Assignment. It is open until it ends as **covered** (the leader takes the Volunteer off, putting someone else in or leaving the spot open; moving or removing the Assignment on the board, or a ChurchAdmin's move, covers it too), **kept** (the leader keeps the Volunteer on, optionally with a reply), **withdrawn** by the Volunteer, or **expired** (the Shift started with it still open). While it is open, a leader or ChurchAdmin may mark it as being looked into (UI: Vou ver), which only the Ministry's leaders and ChurchAdmins see unless its holder chooses to show it to the requester, who then sees who is looking (taking it over keeps that choice; clearing it ends it); the mark still sends nothing. Covering and keeping from the request have an **Undo window**; once it ends, the requester is told at once, and so is anyone the cover put in the spot, outside schedule updated, which never lists that change again. Covering by editing the board has no window and tells them at once. Cancelling its Event or EventTimeBlock closes it too, sending nothing of its own. A move never carries the request along. After a kept request the Volunteer may ask again.
_Avoid_: Need help, late dropout, cancellation, cover request

**Replacement** (pt-BR: Substituto):
The Volunteer a Swap request cover puts in the spot, from the request or by a board edit; a cover that leaves the spot open has none. Once any Undo window ends, the Replacement's Assignment is marked as stepping into a swap (UI: Substituição): its detail says so, names the leader who covered it and shows that leader's message to them, but never who asked or why. The mark belongs to that one Assignment only: undoing the cover takes it away, and a later move of the Replacement, or removing and assigning them again, leaves an ordinary Assignment. A Replacement who asks to swap in turn is covered like anyone else, and the next Replacement is told the same, never about the earlier swap.
_Avoid_: Cover volunteer, substitute (in code), stand-in

**Actor**:
The person who performed an audited action in the scheduling system. An Actor may be a Volunteer, Ministry Leader, or Admin depending on the workflow.
_Avoid_: Leader (when the action may also be performed by volunteers or admins)

**ChurchAdmin** (UI: Admin · pt-BR: Administrador):
A Church Member who holds the Admin Access Role: every management permission across every subordinate scope in that Church, except the bills. The Owner may do everything this glossary lets a ChurchAdmin do. Participation still requires the relevant Scoped Membership.
_Avoid_: Owner, superadmin, manager

**AvailabilityCheck** (UI: Availability · pt-BR: Disponibilidade):
The sheet a Volunteer answers and confirms — one per `(Cycle, Ministry Membership)`, so a Volunteer serving in two Ministries gets two checks. A Ministry **asks for availability** once per Schedule, covering every Shift it serves in that Cycle together, and only after no Shift is flagged. Only Volunteers holding a Role that some Shift in the Cycle needs get a check; one who becomes eligible while the Schedule is asking for availability (joins the Ministry, or gains a Role a Shift needs) gets it at once and counts as not confirmed yet; once the Schedule is published no new check opens (ADR-0020). Losing every needed Role withdraws the check, as leaving the Ministry does; becoming eligible again in the same ask reopens it as not confirmed yet, with the earlier answers kept. Rejoining the Ministry in the same ask makes a new Ministry Membership, so the Volunteer's latest withdrawn check for that Schedule moves to it and reopens the same way; undoing that add moves it back, withdrawn. The ask may carry a **deadline** (UI: Deadline · pt-BR: Prazo), shown to the Volunteer and **past deadline** (pt-BR: Prazo vencido) once passed; answers are still accepted after it. A check is either **not confirmed yet** (pt-BR: Ainda não confirmada; the Volunteer hasn't looked, so nothing is known) or **confirmed** (pt-BR: Confirmada), even with no UnavailableShift: confirmed with none means available for every Shift. A reminder goes only to Volunteers whose check is not confirmed yet; it may also go after publishing, then only to not-confirmed checks with a Shift that still has an unfilled spot. A check shows only the Shifts that need a Role the Volunteer holds, and a confirmed check's answers stay changeable until the Shift is published (open spots excepted, below). After publishing, every check, confirmed or not, may still be answered for its Shifts with an **unfilled spot** (a ShiftRequirement with fewer Assignments than it needs) that haven't started, so any Volunteer may offer for an open spot whether or not they answered on time; its other Shifts are closed, and answering confirms a check not confirmed yet. Being available for overlapping Shifts in two Ministries is allowed; what prevents double-booking is the Assignment, not availability.
_Avoid_: AvailabilityRequest, survey, answer-by date

**UnavailableShift** (UI: Unavailable · pt-BR: Indisponível):
One Shift on an AvailabilityCheck that the Volunteer can't serve. A Volunteer is available by default, so an AvailabilityCheck lists only its exceptions: *Ana's check has 2 UnavailableShifts.* Its atomic unit is a single **Shift** (a "whole day" action just marks every Shift falling on that CalendarDay in the Church Timezone). Because a Ministry splits a long EventTimeBlock into multiple Shifts, per-Shift exceptions express partial availability (serve the first block, not the second) with no extra concept.
_Avoid_: Availability (for the exception), unavailability, mark, blockout, schedule

**Notification** (pt-BR: Notificação):
A private message from the Church to one of its Church Members, any Person who is a member, whether Volunteer, leader or ChurchAdmin. It reaches the bell and may also arrive by email, per kind: most kinds use both, while some, such as the Volunteer Transfer digests, are email-only. Each channel is a sink that can be switched off or lack an address, and delivery policy is unchanged. Someone outside the Church can never receive one. A Notification is only a heads-up: what it points at is reachable from the app by state and permission, never only through it (ADR-0020). Opening one from a list (the bell, Home's "O que mudou" or the Notifications page) takes the member straight to its target and marks it read, as does expanding it on the Notifications page; there is no detail dialog. A few have no target, such as the one telling the receiver that an Ownership Transfer started or was cancelled: they open nothing, so from the bell or Home they lead to the Notifications page, where they are read in full. The bell and Home list unread Notifications only, and the Notifications page keeps the whole history, grouped by day. Five kinds need the member to act, each with a fixed verb: availability opened and availability reminder ("Responder"), Swap request alert ("Resolver"), Cycle ready to prepare ("Preparar"), Ministry Invitation ("Aceitar") and overdue Bill ("Pagar"); every other kind is informational. The verb shows only while what it asks for is still open, decided from the present state when the list is read; the Notification itself stays. The inbox groups kinds into six categories: Escalas (schedule published and updated), Disponibilidade (availability opened and reminder), Trocas (Swap request kinds), Ministérios e convites (added, removed, leader level changed and Ministry Invitation), Eventos (Event cancelled and Event changed) and Igreja (Ownership Transfer started, completed and cancelled); the page filters by category, Ministry, period and unread. A Notification's target always shows its current state, never an error or a sign-in loop: an accepted Ministry Invitation, opened by its recipient, shows when it was accepted and what it offered. Messages that go to an email address rather than a member, such as an Invitation to a new Person, a verification code or a password reset, are **Transactional emails**, not Notifications. Volunteer Notifications are scoped to a **Cycle** (the package), not to a single EventTimeBlock — to keep noise low. Base kinds: added to a Ministry (to a Church Member someone else added, naming the Ministry, the Roles or the leader level, and who added them), removed from a Ministry (to a Church Member whose membership someone else ended, naming who did and carrying their optional message; sent at once, never when someone leaves on their own or a Volunteer Transfer ends it), leader level changed (to a Church Member someone else made leader or volunteer of a Ministry; editing Roles sends nothing), availability opened (also sent to one Volunteer who gains a needed Role during the ask; one who joins during it is told in the added Notification instead, which names the open check and any published Schedule), availability reminder (leader may resend, with a cooldown, to Volunteers not confirmed yet), schedule published (once per Schedule, only to Volunteers with at least one Assignment; a Volunteer whose first Assignment in that Schedule comes after publishing gets it at once, unless a Swap request cover placed them, which tells them itself; their "first Assignment in that Schedule" means the first one they haven't been told about yet, and once told, every later change goes through schedule updated) and schedule updated (sent when the leader chooses to send updates after publishing; it lists only that Volunteer's net changes since they were last told, never for a Shift that has already started). An **Event cancelled** notice goes at once to every Volunteer assigned in a published Schedule when a ChurchAdmin cancels an Event or EventTimeBlock, hidden or not. For a hidden one it, like every Notification about that Event, gives only the day and start time and the Volunteer's own Ministry and Role, never the Event's title; hiding or showing it again sends nothing new; a ChurchAdmin's move reaches Volunteers only through schedule updated. A Swap request alert to a leader (every ChurchAdmin when the Ministry has no leader) is the inverse direction, as is the **Event changed** alert a Ministry's leaders get (every other ChurchAdmin when the Ministry has no leader) when a ChurchAdmin adds, moves or cancels an Event or EventTimeBlock after the Cycle is opened, as is the Cycle-ready notice every active Ministry's leaders get when a Cycle is opened; the leader's answer when keeping the Volunteer on (swap request answered) goes back to the Volunteer. Covering a Swap request tells the requester (covered requester, naming the leader and carrying their optional message) and the person the cover put in the spot, the Replacement (newly placed, saying it is a swap but never naming who left it), as soon as any Undo window ends, outside schedule updated. A **held** Notification is one caused by a change made with an **Undo window**: it waits for that window to end, and an undo inside it means it is never sent.
_Avoid_: VolunteerNotification, Notice, Alert, message, ping

**Undo window** (UI: Desfazer):
The short time after a reversible change in which the person who made it can take it back, during which the Notifications it causes wait. Its length is set by the Platform Operator (default 10 seconds). Once it ends the change stands and its Notifications go out; an undo either takes the whole change back before anyone is told or fails, never half.
_Avoid_: Grace period

**Transactional email** (pt-BR: E-mail transacional):
An email sent to an address, whoever owns it, member or not: an Invitation to someone new, a verification code, a password reset. It has no bell entry and is never a Notification.
_Avoid_: Public notification, system email

**Broadcast** (pt-BR: Transmissão):
A short live item a Module puts on Broadcast Destinations, such as a Kids Big-screen message, and withdraws later; it also ends by itself when its time block ends. It goes to a place, not to a person, so it is never a Notification: it has no bell entry, no read state and no history of its own, and the Module that publishes it keeps whatever record it needs. Broadcast is a Supporting Module: it carries the items and knows nothing about what they say or which Church they belong to.
_Avoid_: Notification, announcement, alert, message

**Broadcast kind** (pt-BR: Tipo de transmissão):
One sort of Broadcast a Module publishes, such as Kids' Big-screen message (a Call number and a Child's first name). The publishing Module decides what it holds and how it looks on a Broadcast Destination, and whether its arrival alerts people.

**Broadcast Destination** (pt-BR: Destino de transmissão):
A place in the app, named by a ChurchAdmin (such as "Telão"), where the live Broadcasts of the kinds it receives show side by side, each in its own kind's format. One Ministry runs it: that Ministry's Volunteers and leaders, and ChurchAdmins, can see it on any signed-in device; its leaders, its Volunteers assigned in the current time block, and ChurchAdmins can act on what it shows (such as marking a message as put on the screen), and every action is recorded under the person who took it and reported back to the publishing Module. When a Broadcast that alerts arrives, the people who can act are told by phone push. Whether a device where it is open shows a pop-up or plays a sound is set per device, because one device may be wired to the church's sound system.
_Avoid_: Screen, channel, board, Destination on its own

**Web push** (pt-BR: Notificação no celular):
A message shown by a person's phone or computer even when the app is closed, on each device where they allowed it. It is best effort: it can arrive late or not at all, and it never breaks through silent mode or Do Not Disturb, so a Module that needs someone to react plans what happens when nobody does. Web push is a Supporting Module: Notifications use it as one more way to reach a person, and a Broadcast that alerts uses it without a bell entry.
_Avoid_: Notification (a Notification is the bell entry; push is one way it can reach a phone), alert

**Timed work** (pt-BR: Tarefa agendada):
Something the app does by itself at a set time or on a repeating schedule, such as telling a Room that a Call is still unanswered, deleting visitor data after 30 days, or issuing Bills on the 1st. When it runs it checks whether it is still needed and does nothing if not, so nothing has to cancel it. Timed work is a Supporting Module; what each job means stays in the Module that asked for it.
_Avoid_: Cron, background job, reminder

**Arrival** (pt-BR: Chegada):
A person saying "I'm here" when they come to serve a Ministry in a time block, so leaders see who came and who did not. Arrival is Core and works for any Ministry; Kids reads it for a Volunteer's Stay in a Room. A Child's check-in is not an Arrival: it stays in Kids.
_Avoid_: Presence, attendance, check-in (for people serving)

## Example Dialogue

**Developer**: "Are volunteers assigned directly to an Event or to a specific EventTimeBlock within the Event?"
**Domain Expert**: "Neither — to a Shift. An Event like 'Sunday Morning' has EventTimeBlocks, each Ministry splits those into Shifts, and a Volunteer serves in one Role at one Sector during one Shift."
**Developer**: "Can a Volunteer serve in multiple Roles during the same Shift?"
**Domain Expert**: "No, a Volunteer can only hold one Assignment per Shift, and never two whose Shifts overlap. We must prevent double-bookings."

**Developer**: "Who performed this audit action — should we call them the Leader or the Actor?"
**Domain Expert**: "Use Actor. Some audit actions are performed by leaders, but others are performed by volunteers or admins, so Actor is the broader canonical term."
