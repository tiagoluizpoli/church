# Church Volunteer Scheduling Context

This context handles the scheduling, availability, and assignment of volunteers to roles within a church's events.

Every term people see on screen or in an email carries its Brazilian Portuguese word as `(pt-BR: …)`, and `UI:` names the English screen word wherever it differs from the term. Code stays English and uses the terms as written here. pt-BR copy uses the masculine generic (*Voluntário*, *escalado*).

## Language

**Person** (pt-BR: Pessoa):
A human the platform knows. Capacities stack on a Person: they log in as a User, belong to one or more Churches as a Church Member, and may in addition lead a Ministry or be a ChurchAdmin. A Person may administer multiple Churches but may be a Volunteer in only one. Every Person has exactly one User. A Person first signs up through one Church and becomes its Church Member by doing so; nobody signs up without a Church, though a Person may later leave every Church.
_Avoid_: Individual, account, user (for the human)

**User**:
A Person's login identity: what authenticates and signs in. It is never shown on screen.
_Avoid_: Account, Person (for the login), member

**Church** (pt-BR: Igreja):
The root tenant representing a distinct congregation or local church body.
_Avoid_: Organization, tenant, customer

**Church Settings** (pt-BR: Configurações da igreja):
The information a ChurchAdmin keeps about their Church, chiefly the identity it presents wherever it appears, in the app and in every communication: its name, Church Slug, logo, website, accent colour, Church Contacts, Social Links and Church Legal Profile. Only a ChurchAdmin may view or change it. The Church Timezone is not part of it.
_Avoid_: Church profile, organization settings, church config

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
The trusted actor that provisions Churches. It is a single User per environment, identified by configuration, that never holds Church Membership in any Church and exists only to create a Church and invite its first ChurchAdmin, and to publish Legal texts.
_Avoid_: Superadmin, root user, system user

**Church Provisioning**:
The act of bringing a Church into existence: the Platform Operator atomically creates the Church and mints the Church Invitation that admits its first ChurchAdmin. It is the only origin of a Church; ordinary invite-only onboarding begins once that first ChurchAdmin has redeemed.
_Avoid_: Church signup, tenant creation, onboarding

**Church Membership**:
The Scoped Membership that grants a Person access to a Church. Its Access Level is `member` (pt-BR: Membro) or `admin` (UI: Admin · pt-BR: Administrador), and it is independent of whether the Person is a Volunteer. A Person gains it at `member` by signing up through the Church, by joining it later, or by redeeming a Church Invitation; joining needs nobody's approval. A Church Member may leave at any time, and a ChurchAdmin may remove one (pt-BR: Remover da igreja); a removed Person may join again, and neither leaving nor removal touches their Family Links. Only a ChurchAdmin raises a Church Member to `admin` or lowers one to `member`; a Church always keeps at least one ChurchAdmin, so the last one cannot be lowered.
_Avoid_: Organization membership, tenant membership

**Church Member** (pt-BR: Membro):
A Person associated with a Church through Church Membership: anyone registered in the Church, whether or not formally received into it (baptism is not implied). Volunteer participation and authority are additive to this base relationship.
_Avoid_: Organization member, tenant member

**Church Invitation** (pt-BR: Convite para a igreja):
An email-addressed invitation for a person outside a Church to become a Church Member, creating or connecting their User identity as needed. Anyone may join through the Church sign-up link without one; it is how a ChurchAdmin or Ministry leader brings a named person in directly, at `admin`, or together with a Ministry Invitation. It grants the `member` or `admin` Access Level; only a ChurchAdmin may invite at `admin`. A person has at most one pending Church Invitation per Church: inviting them as admin while a `member` one is pending raises that one to `admin`, keeping any Ministry Invitation paired with it.
_Avoid_: Sign-up link, magic link, organization invitation

**Church sign-up link** (pt-BR: Link de cadastro):
A Church's public link and QR code through which a person creates their account and, by doing so, joins that Church; a Check-in point and the Public Church Profile lead to the same sign-up. It is the only way to create an account: the platform has no sign-up without a Church.
_Avoid_: Invite link, registration page, sign-up (without a Church)

**Ministry Invitation** (pt-BR: Convite para o ministério):
A targeted invitation to join one Ministry, granting a Ministry Membership at a stated Ministry Access Level together with a set of Roles; at `volunteer` level it names at least one Role. It is addressed either to an existing Church Member or to a Church Invitation, in which case the two are minted as a pair and accepted together. A ChurchAdmin may issue one for any Ministry in their Church; a Ministry leader may issue one for their own Ministry only and may grant only the `volunteer` Ministry Access Level. A TeamLeader cannot issue one. It is never a shareable link, and it never grants Team Membership. A person has at most one pending Ministry Invitation per Ministry; a fresh one is refused while it is pending, even if expired, and is resent instead. Whoever may issue an invitation may resend or revoke it. A revoked invitation is kept, with who revoked it, when, and why (by hand, or because its Ministry was archived, which revokes every pending invitation to it). Revoking the last pending Ministry Invitation paired with a Church Invitation revokes that Church Invitation too.
_Avoid_: Church Invitation, team invitation, invite link, invite token

**Active Church**:
The Church selected as the current scope of an authenticated session. Every protected operation is evaluated within it, and a Person may switch only among Churches where they hold Church Membership.
_Avoid_: Active organization, current tenant

**Scoped Membership**:
An association granting a Person access within one domain scope, such as a Church, Ministry, or Team. Each Scoped Membership carries an Access Level defined by that scope.
_Avoid_: Global role, system role

**Access Level**:
A named level of permitted actions within one Scoped Membership. Access Levels are scope-specific and do not describe the functions a Volunteer performs.
_Avoid_: Role, permission flag

**Ministry** (pt-BR: Ministério):
A high-level department or service area within a Church (e.g., "Kids Ministry", "Worship Ministry"). Carries a ministry-wide `defaultDirection` (all-out by default; all-in is retained but dormant, with no UI toggle) that decides, at Send, what a source-linked EventTimeBlock with no UsualSetup entry gets: all-out excludes it, all-in includes it as one whole-block Shift with no requirements. An explicit UsualSetup entry always wins, a source-less EventTimeBlock is never auto-seeded, and the leader's manual per-EventTimeBlock choices override either. `defaultDirection` is not a template concept. Only a ChurchAdmin creates, renames, or archives a Ministry; it is archived, never deleted, and cannot be archived while it still takes part in an Event that is not yet past.
_Avoid_: Department, group

**Ministry Membership**:
The Scoped Membership that grants a Volunteer access to one Ministry. It carries the Volunteer’s Ministry Access Level and Ministry Roles. Only a ChurchAdmin changes its Ministry Access Level. A ChurchAdmin may change the Roles of any Ministry Membership or end it; a Ministry leader may change the Roles of the `volunteer`-level members of their own Ministry and their own, and may end only `volunteer`-level memberships there. A Role cannot be taken away, nor the membership ended, while an Assignment in that Ministry on an Event not yet past still depends on it. An ended membership is kept with its Roles as history; rejoining takes a new Ministry Invitation.
_Avoid_: Organization team membership, ministry volunteer

**Ministry Access Level**:
The permission level attached to one Ministry Membership: `volunteer` (pt-BR: Voluntário) or `leader` (pt-BR: Líder). It applies only within that Ministry; Team leadership is granted separately per Team. A `leader` may hold no Roles, leading without serving, but is still a Volunteer of that Church, so a Person leads Ministries only in the one Church where they volunteer.
_Avoid_: System role, global role

**Team** (pt-BR: Equipe):
A specific group of Volunteers within a Ministry (e.g., "Acoustic Team", "Media Team").
_Avoid_: Sub-group, crew

**Team Membership**:
The Scoped Membership assigned by an authorized leader to associate a Ministry Volunteer with one Team. Its Access Level is `member` or `leader`; it has no invitation or acceptance lifecycle.
_Avoid_: Organization team membership

**TeamLeader** (pt-BR: Líder de equipe):
A Volunteer whose Team Membership has the `leader` Access Level. A Volunteer may lead multiple Teams without gaining authority over the rest of the Ministry.
_Avoid_: Sub-leader, deputy

**Role** (pt-BR: Função):
A function a Volunteer is able to perform within one Ministry (e.g., "Vocalist", "Guitarist", "Teacher", "Usher", or "Sound Technician") — a qualification, not where the Volunteer stands; that is the Sector. Each Role belongs to exactly one Ministry and may support scheduling, communication, training, and other Ministry workflows. A ChurchAdmin may manage the Roles of any Ministry; a Ministry leader may manage the Roles of their own Ministry, since the leader is the one who knows what the Ministry needs. A Role is archived, never deleted: archiving hides it from new use but keeps the qualifications and history that name it, and a rename shows through history.
_Avoid_: Permission, access level, system role, job

**Sector** (pt-BR: Setor):
A named spot or duty within one Ministry where its Volunteers are placed for a Shift (e.g., "Babies Room", "Main Door", "Visitor Reception", "Templo", "Stage"). Each Sector belongs to exactly one Ministry and is registered once, then reused Cycle after Cycle; every Ministry that sets a headcount has at least one. Nobody belongs to a Sector: which Volunteers may serve there follows from their Roles alone. A ChurchAdmin may manage the Sectors of any Ministry; a Ministry leader may manage the Sectors of their own Ministry. A Sector is archived, never deleted, and a rename shows through history. Neither a Sector nor a Role can be archived while an upcoming ShiftRequirement or the Ministry's UsualSetup still uses it.
_Avoid_: Team, post, station, position, place, area

**Volunteer** (pt-BR: Voluntário):
A Church Member who participates in one or more Ministries and may serve in one or more Roles. A Person may have only one **active** Volunteer profile, even when that Person administers multiple Churches. Earlier participation in another Church survives as a Retired Volunteer Profile.
_Avoid_: User, member, worker

**Retired Volunteer Profile**:
The Volunteer profile a Person held in a Church they have transferred away from. It is never deleted and never re-attributed to another Church: it keeps its original Church and carries the Assignments, Ministry Memberships, and AvailabilityCheck history served under it, so past service always reads as service to the Church it was given to. It grants no participation — a retired profile receives no Assignments and answers no AvailabilityCheck. A Person may hold many retired profiles but only one active one.
_Avoid_: Inactive volunteer, archived volunteer, old profile

**Volunteer Transfer** (pt-BR: Transferência de voluntário):
The self-directed move of a Person's Volunteer participation from one Church to another. It retires the Volunteer profile in the former Church and creates a new one in the destination, ending the Person's Ministry and Team Memberships and withdrawing future Assignments in the former Church while preserving historical service and audit attribution. Nothing carries across: the new profile is born fresh, without the former Church's notes or status. Church Membership is independent and is not ended by a Volunteer Transfer. The former Church cannot prevent the move.
_Avoid_: Volunteer reassignment, Church-approved transfer

**Event** (pt-BR: Evento):
A scheduled gathering owned by the Church (e.g., "Sunday Service" or a multi-day retreat). An Event belongs to exactly one Cycle and may span one day or several. Its start and end are always Instants, given to it rather than implied by any kind of Event, and it holds at least one EventTimeBlock, every one within its bounds; a manually added Event starts with one EventTimeBlock covering the whole Event, which may be kept or replaced by finer ones (a retreat may be one block or one per session). It belongs to the CalendarDay its start falls on, so a gathering running from 22:00 Friday to 01:00 Saturday is a Friday Event. Many Ministries participate in a single Event; the Event itself is not owned by any one Ministry. Its lifecycle is `draft → scheduled` (its Cycle sent) `→ cancelled` (pt-BR: Cancelado) / `→ past`. Once its Cycle is sent, a ChurchAdmin may still **move** it (a new start, same duration, its EventTimeBlocks and Shifts moving with it) or **cancel** it, until it starts; a cancellation is final (no reopening), and the Event stays visible as cancelled. An Event is never "published" — publishing is per Schedule, not per Event.
_Avoid_: Gathering, service

## Check-in

Shared machinery that Kids uses now and other Modules may use later, such as courses. It knows nothing about churches or children: the Module that uses it gives its Places their meaning, decides when they are open, and decides what each tag shows.

**Place** (pt-BR: Local):
Somewhere people are checked in, such as a Kids Room. The Module using it decides when it is open and may give it a maximum number of people looked after there, which only measures how full it is and never turns anyone away.
_Avoid_: Room (for the shared idea), venue, location

**Stay** (pt-BR: Presença):
Someone's time at a Place, from being checked in until being checked out, during one occasion the using Module names, such as a Kids Occurrence. Each Stay says whether its person is looked after there, such as a Child, or works there, such as a team member who said they are there; a Place's maximum counts only those looked after. A working Stay is kept after it ends, so who was expected and who came can be compared later. A Stay starts only while the using Module says the Place is open.
_Avoid_: Attendance, session, visit

**Check-in point** (pt-BR: Ponto de check-in):
A place at the venue where people are checked in and come back to be checked out, shown as a QR code and served by one Tag output. It names a place, not a room, and serves one or more Places. Its QR code stands for one fixed address for the point's whole life: restyling it, such as adding the Church logo, redraws the image and never changes the address. The code alone lets nobody in without the person's own login. In Kids, Guardians check Children in here, only into the Rooms it serves (a Child whose Room it does not serve is sent to the point that does), and check-out happens here, though a Room's people may also check a Child out when needed.
_Avoid_: Station, kiosk, totem, room QR

**Tag output** (pt-BR: Saída de etiquetas):
How one Check-in point produces the tags the using Module asks for. The Module decides what each tag shows and whether it may be produced again: in Kids a Child tag may be, a Guardian tag never once produced. A point with none still checks people in, and Kids Children wait "sem etiqueta" until a tag is produced. Each point chooses its own, so a Church never depends on one kind of printer.
_Avoid_: Printer setting, print config

**Virtual printer** (pt-BR: Impressora virtual):
A Tag output that shows the tags still to be produced on a page opened at the Check-in point, at label size, where the team may print them themselves; it keeps no history of past tags. It needs no installed printer, and a real printer later replaces it at the same point.
_Avoid_: Print preview, printer emulator (an emulator is a test tool, not this)

## Kids

**Occurrence** (pt-BR: Ocorrência):
One time block of an EventTemplate on one CalendarDay, such as "Culto manhã · 6 dez", or a one-off a Kids leader opens by hand for anything no template covers. A Ministry that serves Kids chooses which template blocks it serves, and only those open its Rooms. When Volunteer Scheduling is on, the Event made from that block decides instead: if it was moved, Kids follows it, and if it was cancelled, there is no Occurrence.
_Avoid_: Service, session, meeting

**Family** (pt-BR: Família):
The Guardians and the Children they share. Each Child belongs to exactly one Family, and every Guardian in it may check in and manage every Child in it. A Guardian may belong to several Families, and separated parents stay Guardians of the same Family. A Guardian may leave the Family at any time, except the Guardian who made an open Check-in, who stays until its Children are checked out; a Family cannot be unlinked from a Church while a Check-in there is open. Every Guardian is told when another Guardian joins or leaves, but nobody can veto it. A Child never moves to another Family; one that must is deleted and registered again in the right Family.
_Avoid_: Household, family group, grupo familiar, casa

**Family Link** (pt-BR: Vínculo da família):
A Guardian's act of making their Family known to one Church, so it may check the Children in there. A Family belongs to its Guardians, not to any Church, and needs no Church Membership to be linked; only Churches it is linked to see its Children. Unlinking ends that Church's access, but the attendance that Church already recorded stays with it.
_Avoid_: Family registration (per Church), church family, family membership

**Family invitation** (pt-BR: Convite para a família):
A single-use link a Guardian shares, by WhatsApp or email, for another adult to join the Family as a Guardian. It expires after 7 days, and any Guardian may revoke it. It grants the Family only, never Church Membership, though an invitee without an account signs up through the inviter's Church unless they choose their own.
_Avoid_: Share link, family code

**Child** (pt-BR: Criança):
A child a Family brings to Kids. A Child is not a Person: it has no User, no Church Membership and no login, and holds only what check-in needs. A Child with no Check-in at any Church for 18 months is deleted, its attendance anonymised, 30 days after its Guardians are warned, unless one of them keeps it.
_Avoid_: Kid, minor, dependent, member (for a Child)

**Care notes** (pt-BR: Cuidados):
Short instructions a Guardian gives the room about how to look after a Child, such as autism or a food restriction, in free text plus a few standard flags. They are health data, given under their own consent, and seen only by the volunteers of the room the Child is in, apart from the Care stamps and Tag note a Guardian chooses to print on the Child tag.
_Avoid_: Medical record, medical registry, health profile

**Guardian** (pt-BR: Responsável):
An adult in a Family who answers for its Children: either a Person, or a Guardian contact until that adult has an account.
_Avoid_: Parent (when meaning any Guardian), responsible, tutor

**Guardian contact** (pt-BR: Contato do responsável):
A Guardian known only by name and phone, with no login, as registered at the desk for a visitor. It lets the Church reach the Guardian by hand and show its Call number on the big screen, but it can never receive a Call in the app. No consent, Care notes or photo are taken for it. It and the Children registered with it are kept only until 30 days after its last desk Check-in, unless that adult claims them by signing up through the claim code printed on its Guardian tag, when the new Person takes its place in the Family.
_Avoid_: Visitor account, guest user

**Check-in** (pt-BR: Check-in):
A Child's Stay in Kids at one Church, from the moment it is checked in until a volunteer releases it at check-out. A Guardian starts it by scanning a Check-in point with their own phone, or a desk volunteer starts it for a Guardian who brought the Child; it is never started before the Child is there. One scan may check in several Children of the same Family. A Child has at most one open Check-in, but once checked out it may be checked in again at once, as many times a day as needed, each time with a new Pickup code. A Check-in belongs to the Occurrence it starts in; one still open when its Ministry's Wrap-up time ends is an anomaly for the Kids leaders, never taken as picked up. A new Check-in of the same Child at that Church closes a forgotten one, recorded as never checked out.
_Avoid_: Attendance (for the open stay), session, drop-off




**Room** (pt-BR: Sala):
A Sector of a Ministry that serves Kids where Children are checked in, such as "Berçário" or "Sala sensorial"; Kids makes it a Place. Its people are the team members who said they are there for the running Occurrence; other Sectors of the same Ministry stay duties. A Room is open for check-in from its Ministry's Prep time before an Occurrence the Ministry serves until that Occurrence ends; check-in is never closed earlier. It may name an age range, which lets the app place Children there by age; a Room without one, such as a sensory room, is reached only by a move. It may also name a maximum number of Children, which only shows leaders how full the room is and never turns a Child away.
_Avoid_: Classroom, area, check-in point

**Room placement** (pt-BR: Sala fixa):
A Kids leader's standing choice of the Room one Child goes to at their Church, whatever the Child's age, such as a five-year-old who stays in the nursery. It belongs to the Church, never to the Family, and lasts until a leader removes it. Without one, the app places the Child by age in an open Room. A Child that fits no open Room waits at its Check-in point for the team there, who either accept it and choose its Room, or turn it away; the app never picks a Room for it. A Child has one Room placement per Church, not one per weekday.
_Avoid_: Room override, exception, preferred room

**Move** (pt-BR: Mudança de sala):
A volunteer's or Kids leader's transfer of a checked-in Child to another Room. The Child keeps the same Check-in and Pickup code, the Guardian who made the Check-in is told, and the move is kept.
_Avoid_: Transfer, re-check-in

**Pickup code** (pt-BR: Código de retirada):
The secret that releases the Children of one Check-in, new for every Check-in and shared by all the Children it covers. It is shown as a QR code on the Guardian tag and in the app of every Guardian of the Family, whoever made the Check-in, so any Guardian may pick up. Scanning it shows the volunteer the Children and the Family's Guardians, so the volunteer can check the adult in front of them by face or by name before releasing; typing it is a last resort.
_Avoid_: Security code, checkout code, family code, token

**Child tag** (pt-BR: Etiqueta da criança):
The label stuck on a Child at check-in. Its QR code only identifies the Child's Check-in inside the app and never releases the Child, because anyone can read a toddler's back.
_Avoid_: Name tag, badge, sticker (alone)

**Guardian tag** (pt-BR: Etiqueta do responsável):
The label an adult keeps after a Check-in, carrying its Pickup code and naming the Children it covers. It is printed only for a Check-in the desk makes for a Guardian contact; a Guardian with the app carries the Pickup code there.
_Avoid_: Parent receipt, claim ticket, security tag

**Care stamp** (pt-BR: Selo de cuidado):
A small icon printed on a Child tag for one of the standard Care notes flags (neurodivergence, allergy or food restriction, medical condition, mobility or physical support), telling the room at a glance that a Child needs particular care before anyone opens the app. The set is the same in every Church. Stamps print only with a Guardian's own consent to showing them, since the tag is public.
_Avoid_: Badge, medical icon, alert

**Tag note** (pt-BR: Aviso na etiqueta):
One short line a Guardian writes to print beside the Care stamps, saying how to act in the first minute ("chame pelo nome, não responde a comandos"). Under the same consent as the stamps, and optional.
_Avoid_: Sticker note, care summary

**Pickup restriction** (pt-BR: Restrição de retirada):
A Church's own record that a named Guardian must not take a Child away from it, set by its Kids leadership after seeing a court order in person; the reason is seen by Kids leaders only. A restricted Guardian stays in the Family but cannot check that Child in or out at that Church, receives no Calls or Notices about that Child there, and is told only to speak to the Kids leadership. An adult who is not a Guardian needs no restriction: without a Pickup code only a Release override lets them take a Child. It belongs to the Church, never to the Family, so it does not follow the Child to another Church. While it lasts, the restricted Guardian is frozen in the whole Family, at every Church: they may still see the Children's basic data and leave the Family, but may not invite anyone, approve a join request, change or delete a Child, or withdraw a consent, and are pointed to that Church's Kids leadership. Lifting the restriction ends the freeze at once.
_Avoid_: Custody block, ban, removing a Guardian

**Release override** (pt-BR: Liberação manual):
A Kids leader's release of a Child to an adult who cannot show its pickup code, after checking that adult against the Family's Guardians. It records who released the Child, to whom, that an identity document was checked (never its number) and why. A plain volunteer cannot give one.
_Avoid_: Manual checkout, bypass, forced checkout

**Call** (pt-BR: Chamada):
A request for a Child's Guardians to come to the Child's Room, meeting at the Check-in point that serves it, sent by the room's people or a Kids leader while the Child is checked in. It reaches every Guardian of the Family with an account. While a call is open the room sees the Guardians' phone numbers. The reason stays inside the app; the lock screen only says the Child needs them. A Guardian answers "on my way" or "can't come"; a call nobody answers in the Church's set time is unanswered, and the room may call again or put it on the big screen as a Big-screen message. A volunteer closes it as resolved, with an optional note. A Child has one open call at a time, but may be called for again after that one is resolved, and every call stays in the Check-in's history.
_Avoid_: Page, pager, summon, alert, notification (for a call), phone call (a volunteer ringing a Guardian contact is a phone call, not a Call)

**Notice** (pt-BR: Aviso):
A message telling a Guardian about a change to a Check-in that asks nothing of them, such as a Move. It goes to the Guardians who receive Calls for that Check-in.
_Avoid_: Call, alert

**Big-screen message** (pt-BR: Mensagem para o telão):
A Call number with the Child's first name that the room publishes for the big screen when a Call goes unanswered, and that is withdrawn when the Call is resolved or the room takes it off. Kids only publishes it; how it reaches the screen and who shows it is not Kids' concern.
_Avoid_: Big-screen request, screen notification, projection alert

**Call number** (pt-BR: Número de chamada):
A short number given to each Check-in, counted from 1 in each Occurrence of a Church and shared by the Children it covers. It is not secret: it is printed on the Child tag and Guardian tag, shown in every Guardian's app, and shown on the big screen with the Child's first name when the room cannot reach a Guardian through a Call. It never releases a Child.
_Avoid_: Code, pickup number, ticket number

**Room list** (pt-BR: Lista da sala):
The Children checked in to one Room right now, as the room's people and the Kids leaders see it during the service.
_Avoid_: Roster, attendance list, chamada

**Kids leader** (pt-BR: Líder do Kids):
A Person who leads a Ministry that serves Kids, or any ChurchAdmin of that Church. Several Ministries of a Church may serve Kids; their Rooms form one pool, and a Kids leader of any of them acts across all of the Church's check-in. Only a Kids leader gives a Release override, sets a Pickup restriction or a Room placement, adds or removes people on a running Shift, and resolves Kids alerts.
_Avoid_: Kids admin, coordinator, supervisor

**Kids team on duty** (pt-BR: Equipe do Kids em serviço):
The Kids leaders and Volunteers of a Ministry that serves Kids who said they are there, at one of its Rooms or Check-in points, for the running Occurrence. Saying so is a working Stay: it ends when they leave or switch place, or when the Ministry's Wrap-up time runs out. When Volunteer Scheduling is on, an Assignment only suggests where to say so; someone assigned who has not said they are there is shown as not arrived, and that is kept. They do the desk work: checking in a Family that cannot scan, registering a visitor Family and producing tags.
_Avoid_: Desk volunteer (as a separate role), staff, on-duty volunteer (for scheduling's Assignment alone)

**Kids alert** (pt-BR: Alerta do Kids):
Something on a service day that needs a Kids leader now, such as a Child placed outside its Room's range, a Check-in still open after the service, or a volunteer asking for the leadership at the door. It is pushed to the Kids leaders on duty, or to every Kids leader when none is on duty, any Kids leader may see and act on it, and it stays listed until one of them resolves it with a note.
_Avoid_: Anomaly, error, notification (for an alert), Call

## Privacy

**Legal text** (pt-BR: Texto legal):
A text the platform shows people about their data and its use: the Privacy notice, a Consent text or the Church terms. Each is published in numbered versions that never change once published; a new version is either a wording fix or a material change. Only the Platform Operator publishes them, and only in pt-BR.
_Avoid_: Policy, document, terms (for any Legal text)

**Privacy notice** (pt-BR: Aviso de privacidade):
The public Legal text that tells everyone what the platform collects, why, who sees it and how to exercise their rights, with a section on Kids and a short version written for children. People are informed of it, never asked to accept it; a material change is announced the next time they open the app.
_Avoid_: Privacy policy, política de privacidade

**Consent** (pt-BR: Consentimento):
A Guardian's recorded agreement to one Consent text, for check-in, the photo, Care notes or showing Care stamps on the tag, kept with the version agreed, when and by whom. One Guardian's Consent covers the Family. A material change asks again the next time a Guardian uses Kids; until then the earlier Consent still covers what it covered, and check-in never waits for it. Withdrawing a Consent deletes the data it covered.
_Avoid_: Opt-in (for Consent), acceptance, authorisation

**Church terms** (pt-BR: Termos da igreja):
The Legal text a Church accepts to use Kids, under which the Church answers for the attendance it records and the platform keeps it on the Church's behalf. A ChurchAdmin accepts them while setting Kids up. A material change takes effect on a date at least 30 days after it is published; a Church that has not accepted by then stops checking in, may still export its attendance or accept for 30 more days, and then has that attendance anonymised.
_Avoid_: Contract, DPA, platform terms (for the Church terms)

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
A church-scoped planning window over an arbitrary **CalendarDay** range (a week, a month, a quarter — presets are UI sugar over `startDate`/`endDate`). Boundaries are CalendarDays, never a TimeOfDay and never Instants, so they carry no offset of their own, and both are included: a 12–25 October Cycle covers the 25th. It is the aggregate a ChurchAdmin drafts and then **sends to the Ministries** (UI: Send to Ministries · pt-BR: Enviar aos ministérios); it parents the Events planned within it. Its states are **Draft · Sent · Past** (pt-BR: Rascunho · Enviado · Encerrado). While draft it may be renamed, have its dates changed (never so that one of its Events falls outside), or be deleted with its Events. Sending needs at least one Event and cannot be undone; it pre-fills each Ministry from its UsualSetup (and, for blocks with no entry, its `defaultDirection`, which is all-out today), leaving every Ministry free to opt in while preparing. Cycle date ranges for a Church must not overlap, though gaps between Cycles are allowed. An Event belongs to the Cycle containing the CalendarDay its start Instant falls on in the Church Timezone, and may leak past that Cycle's last day into later ones.
_Avoid_: PlanningCycle, lock, Month, MonthlyPlan, schedule

**EventTemplate** (UI: Event template · pt-BR: Modelo de evento):
A church-owned, ChurchAdmin-configured blueprint for recurring single-day gatherings (services or any regular non-service gathering), falling on the CalendarDays its Recurrence names. Holds ordered TemplateTimeBlocks. Applying it to a Cycle creates one Event per CalendarDay in the Cycle that its Recurrence names, with one EventTimeBlock per TemplateTimeBlock — the point at which the template's TimeOfDay values become Instants. Multi-day and one-off dynamic Events are created manually, not from a template. Only a ChurchAdmin manages EventTemplates; a template's name is unique in its Church and it holds at least one TemplateTimeBlock. Several templates may fall on the same CalendarDay. Changing or deleting a template reaches only later applications; Events already generated from it are their own copies and stay as they are.
_Avoid_: ServiceTemplate, WeekdayTemplate, RecurringEvent

**Recurrence** (pt-BR: Recorrência):
The rule naming which CalendarDays an EventTemplate falls on. It is either **weekly**, on one or more weekdays, or **monthly**, on a list of entries that may mix kinds: an ordinal of a weekday (1st to 5th, or last, such as "1st Sunday" or "last Friday"), a day of the month (such as the 15th), or the last day of the month. Monthly entries count against the calendar month, never the Cycle, so a Cycle starting mid-month still gets the month's 1st Sunday only if it contains it. An entry naming a day a month lacks (a 5th Sunday, the 31st in April) names nothing that month; it never moves to another day. Several entries naming the same day still name it once. Every-other-week patterns and one-off exceptions to a Recurrence do not exist; a single unwanted Event is deleted or cancelled instead.
_Avoid_: Frequency, Repeat, Schedule, Pattern

**Template Precedence** (pt-BR: Prioridade):
A ChurchAdmin's answer to two EventTemplates colliding: both fall on some CalendarDay and some of their TemplateTimeBlocks overlap in time there. It is asked when either template is saved into the collision, recorded once per pair, and says either that both are kept or which one wins. On a day the winner falls on, each of the loser's TemplateTimeBlocks that overlaps one of the winner's is not generated; its other blocks still are, and a loser left with no block makes no Event that day. Whether a winner falls on a day is judged by its Recurrence alone, so a template beaten by one that is itself beaten stays beaten. It only shapes later applications: Events already in a Cycle are never removed by it. Deleting either template removes it.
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

**UsualSetup** (UI: Usual setup · pt-BR: Configuração padrão):
A per-Ministry standing rule declaring which EventTemplate TemplateTimeBlocks that Ministry is always on (e.g. "Projection serves every Sunday block, Wednesday night"). Per TemplateTimeBlock it records: whether the Ministry serves it, how the Ministry splits it into Shifts, and the headcount per Shift (per Sector and Role). Applying EventTemplates only creates calendar copies. The definitive pre-fill happens when the Cycle goes Draft to Sent: inside the Send transaction, the latest setup and the Ministry's `defaultDirection` seed the Ministry's inclusions, Shifts, and ShiftRequirements in its MinistryParticipation, which the leader then confirms and tweaks. Send refuses a Cycle whose Draft Events already hold staffing, and Applying onto an already-Sent Cycle adds calendar copies the leader opts into while preparing. Bound to templates through the TemplateTimeBlock each EventTimeBlock came from. It is a pre-fill helper only. The Ministry's `defaultDirection` is a separate ministry-wide setting, not part of the setup; it only decides blocks the setup has no entry for. A TemplateTimeBlock the Ministry serves names at least one headcount; a (Sector, Role) pair it leaves out is not needed. A ChurchAdmin or the Ministry's leader maintains it, and a save made before Send takes effect at Send, while a later save never reseeds an already-Sent Cycle, which keeps what it was seeded with.
_Avoid_: MinistryServingProfile, StandingInvolvement, MinistryDefault, profile

**MinistryParticipation**:
A single Ministry's preparation of a sent Event — the set of EventTimeBlocks that Ministry is **opted into** (stored as inclusions; an EventTimeBlock with no inclusion means the Ministry is not serving it), its per-EventTimeBlock staffing, and its stage. One per (Ministry, Event). Its stages, with the leader's action that enters each:

| Stage | Action (EN · pt-BR) | Status (EN · pt-BR) |
|---|---|---|
| preparing | Prepare · Preparar | Preparing · Em preparação |
| availability requested | Ask for availability · Pedir disponibilidade | Availability requested · Disponibilidade solicitada |
| assigning | Assign · Montar escala | Assigning · Montando escala |
| published | Publish · Publicar escala | Published · Escala publicada |

A Ministry moves its MinistryParticipations through these stages one Schedule at a time: it asks for availability, assigns and publishes the whole Schedule together, independently of other Ministries on the same Events. It may assign once it has asked for availability; its first Assignment moves it from availability requested to assigning, and answers are still accepted afterwards. Inclusions default to nothing and are seeded from the Ministry's UsualSetup when the Cycle is sent; the leader confirms and adds one-off inclusions for dynamic Events. This is where per-Ministry scheduling state lives, since the Event is church-owned.
_Avoid_: Tailoring, Rostering, Participation, involvement, ministry event

**Schedule** (pt-BR: Escala):
One Ministry's part of one sent Cycle: its MinistryParticipations in that Cycle taken together. It is the unit a Ministry prepares, asks availability for, assigns and publishes, and it shows as one row with its stage on the Schedules list ("Kids · Outubro 2026"). A Volunteer sees the published Schedules of the Ministries they serve in. In pt-BR *escala* also names an Assignment, so a Schedule is always qualified: *Escala do Kids · Outubro 2026*, *Escalas dos ministérios*.
_Avoid_: Ministry-cycle, roster, rota

**EventTimeBlock** (UI: Time block · pt-BR: Horário):
A church-level block of time within an Event — a shared service block (e.g. the 10:30 service) or an overall span — that Ministries opt into or out of. Its bounds are Instants. It is the same for every Ministry; per-Ministry subdivision happens below it in Shifts. Once the Cycle is sent, a single EventTimeBlock may be moved (same duration, its Shifts moving with it, the Event's bounds stretching to hold it) or cancelled on its own, until it starts. A ChurchAdmin may mark an EventTimeBlock public, until it starts; an Event is a **Public Event** while at least one of its EventTimeBlocks is. A Public Event is seen only once its Cycle is sent, stays seen as cancelled when it, or every public EventTimeBlock in it, is cancelled, and drops out of sight once past. Every move of a public EventTimeBlock after Send is kept, so the public can follow how it was rescheduled.
_Avoid_: TimeSlot, slot, period

**Shift** (pt-BR: Turno):
A Ministry's subdivision of an EventTimeBlock inside its MinistryParticipation — the actual piece it staffs, bounded by Instants. Two Ministries may split the same EventTimeBlock differently (projection 2×4h, kids 4×2h). Default is one Shift equal to the whole EventTimeBlock (no split). A Shift must lie entirely within its parent EventTimeBlock's bounds — enforced as a domain invariant and by the creation form. Shifts are created either by dividing the EventTimeBlock into N equal parts or by setting times manually (unequal parts allowed). ShiftRequirements, Assignments, and UnavailableShifts all attach to a Shift, not the EventTimeBlock. A Shift with no ShiftRequirement is an anomaly, not a way to say "nobody needed": it is flagged, and the Ministry cannot ask for availability until it is fixed. A Ministry that needs nobody for a Shift removes the Shift or opts out of the EventTimeBlock.
_Avoid_: Sub-slot, slot, block, period

**Prep time** (pt-BR: Tempo de preparo):
How long before a gathering a Ministry starts working for it, such as Kids opening check-in or Projection setting up the pre-service slides. Each Ministry sets its own, and every Module that Ministry serves follows it.
_Avoid_: Lead time, buffer, opening time

**Wrap-up time** (pt-BR: Tempo de encerramento):
How long a Ministry's people keep working after a gathering ends, or after the Ministry's last Shift in it when Volunteer Scheduling is on, such as Kids checking Children out or the band putting the gear away. Each Ministry sets its own, and every Module that Ministry serves follows it. A Shift is completely done only when its wrap-up time is over. Assigning someone whose wrap-up time runs into another Assignment of theirs only warns the leader doing the assigning; it never blocks.
_Avoid_: Pickup time, buffer, overtime

**ShiftRequirement** (UI: People needed · pt-BR: Pessoas necessárias):
The staffing need for one Role at one Sector within a **Shift**, owned by one MinistryParticipation (e.g., Babies Room: Teacher ×1, Helper ×3). The Sector is always present. Its headcount is **people needed**, shown against progress as "3 of 5 assigned" (pt-BR: "3 de 5 escalados"). It is at least one: a Role not needed at a Sector has no ShiftRequirement, which the screens show as 0. It cannot drop below the Volunteers already assigned to it.
_Avoid_: SlotRequirement, staffing need, requirement

**Assignment** (pt-BR: Escala):
The placement of a Volunteer into exactly one ShiftRequirement — a Role at a Sector within a **Shift** — scoped to a MinistryParticipation. In pt-BR it shares *escala* with Schedule, so it is always qualified by its day and time (*Escala de dom 12 out · 10:30*); the verb is *escalar*, a placed Volunteer is *escalado*, and *Minha escala* (UI: My schedule) gathers a Volunteer's Assignments. One Assignment per Volunteer per Shift, and never two Assignments for one Volunteer whose Shifts overlap, in any Ministry (no double-booking): the first Ministry to assign someone holds them for that time. When a ChurchAdmin moves an Event or EventTimeBlock so that someone would be double-booked, that person's Assignment on the moved one is withdrawn. Cancelling an Event or EventTimeBlock cancels its Assignments. A Volunteer sees their Assignments only once the Schedule is published, and does not confirm or decline them: a published Assignment means they serve. Assignments can be added, moved or removed, before or after publishing, until their Shift starts; from then on they are fixed, except that a Kids leader may add or remove people on a running Shift of a Ministry with check-in, so whoever really stands in a Room sees it.
_Avoid_: Booking, scheduling, escalação (pt-BR)

**Swap request** (pt-BR: Pedido de troca):
A Volunteer's request to be taken off one of their published Assignments whose Shift has not started, asking the leader to put someone else in their place. The Volunteer is expected to find that person first and say who. The Assignment stays until the leader changes it: a request never removes anyone by itself. One open request per Assignment. It ends as **covered** (the leader moved or removed the Assignment, or a ChurchAdmin's move withdrew it), **kept** (the leader keeps the Volunteer on, optionally with a reply), **withdrawn** by the Volunteer, or **expired** (the Shift started with it still open). Cancelling its Event or EventTimeBlock closes it too, sending nothing of its own. Moving or removing the Assignment closes its open request as covered: a move never carries the request along. Its note is seen only by the Ministry's leaders and ChurchAdmins.
_Avoid_: Need help, late dropout, cancellation, cover request

**Actor**:
The person who performed an audited action in the scheduling system. An Actor may be a Volunteer, Ministry Leader, or Admin depending on the workflow.
_Avoid_: Leader (when the action may also be performed by volunteers or admins)

**ChurchAdmin** (UI: Admin · pt-BR: Administrador):
A Church Member whose Church Membership grants management authority across every subordinate scope in that Church. Participation still requires the relevant Scoped Membership.
_Avoid_: Owner, superadmin, manager

**AvailabilityCheck** (UI: Availability · pt-BR: Disponibilidade):
The sheet a Volunteer answers and confirms — one per `(Cycle, Ministry Membership)`, so a Volunteer serving in two Ministries gets two checks. A Ministry **asks for availability** once per Schedule, covering every Shift it serves in that Cycle together, and only after no Shift is flagged. Only Volunteers holding a Role that some Shift in the Cycle needs get a check; one who becomes eligible later (joins the Ministry, or a Role they hold becomes needed) gets it with the next reminder. The ask may carry a **deadline** (UI: Deadline · pt-BR: Prazo), shown to the Volunteer and **past deadline** (pt-BR: Prazo vencido) once passed; answers are still accepted after it. A check is either **not confirmed yet** (pt-BR: Ainda não confirmada; the Volunteer hasn't looked, so nothing is known) or **confirmed** (pt-BR: Confirmada), even with no UnavailableShift: confirmed with none means available for every Shift. A reminder goes only to Volunteers whose check is not confirmed yet. A check shows only the Shifts that need a Role the Volunteer holds, and its answers stay changeable after confirming until the Shift is published. Being available for overlapping Shifts in two Ministries is allowed; what prevents double-booking is the Assignment, not availability.
_Avoid_: AvailabilityRequest, survey, answer-by date

**UnavailableShift** (UI: Unavailable · pt-BR: Indisponível):
One Shift on an AvailabilityCheck that the Volunteer can't serve. A Volunteer is available by default, so an AvailabilityCheck lists only its exceptions: *Ana's check has 2 UnavailableShifts.* Its atomic unit is a single **Shift** (a "whole day" action just marks every Shift falling on that CalendarDay in the Church Timezone). Because a Ministry splits a long EventTimeBlock into multiple Shifts, per-Shift exceptions express partial availability (serve the first block, not the second) with no extra concept.
_Avoid_: Availability (for the exception), unavailability, mark, blockout, schedule

**Notification** (pt-BR: Notificação):
A private message from the Church to one of its Church Members, any Person who is a member, whether Volunteer, leader or ChurchAdmin. It reaches the bell and may also arrive by email, per kind: most kinds use both, while some, such as the Volunteer Transfer digests, are email-only. Each channel is a sink that can be switched off or lack an address, and delivery policy is unchanged. Someone outside the Church can never receive one. Messages that go to an email address rather than a member, such as an Invitation to a new Person, a verification code or a password reset, are **Transactional emails**, not Notifications. Volunteer Notifications are scoped to a **Cycle** (the package), not to a single EventTimeBlock — to keep noise low. Base kinds: availability opened, availability reminder (leader may resend, with a cooldown, to Volunteers not confirmed yet), schedule published (once per Schedule, only to Volunteers with at least one Assignment) and schedule updated (sent when the leader chooses to send updates after publishing; it lists only that Volunteer's net changes since they were last told, never for a Shift that has already started, and names a Swap request the change covered). An **Event cancelled** notice goes at once to every Volunteer assigned in a published Schedule when a ChurchAdmin cancels an Event or EventTimeBlock; a ChurchAdmin's move reaches Volunteers only through schedule updated. A Swap request alert to a leader is the inverse direction, as is the **Event changed** alert a Ministry's leaders get (every other ChurchAdmin when the Ministry has no leader) when a ChurchAdmin adds, moves or cancels an Event or EventTimeBlock after the Cycle is sent, as is the Cycle-ready notice every active Ministry's leaders get when a Cycle is sent; the leader's answer when keeping the Volunteer on (swap request answered) goes back to the Volunteer.
_Avoid_: VolunteerNotification, Notice, Alert, message, ping

**Transactional email** (pt-BR: E-mail transacional):
An email sent to an address, whoever owns it, member or not: an Invitation to someone new, a verification code, a password reset. It has no bell entry and is never a Notification.
_Avoid_: Public notification, system email

## Example Dialogue

**Developer**: "Are volunteers assigned directly to an Event or to a specific EventTimeBlock within the Event?"
**Domain Expert**: "Neither — to a Shift. An Event like 'Sunday Morning' has EventTimeBlocks, each Ministry splits those into Shifts, and a Volunteer serves in one Role at one Sector during one Shift."
**Developer**: "Can a Volunteer serve in multiple Roles during the same Shift?"
**Domain Expert**: "No, a Volunteer can only hold one Assignment per Shift, and never two whose Shifts overlap. We must prevent double-bookings."

**Developer**: "Who performed this audit action — should we call them the Leader or the Actor?"
**Domain Expert**: "Use Actor. Some audit actions are performed by leaders, but others are performed by volunteers or admins, so Actor is the broader canonical term."
