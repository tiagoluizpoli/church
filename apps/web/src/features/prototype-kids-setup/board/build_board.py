"""Build an Excalidraw board of the Kids journeys from journey specs + screenshots.

usage: python3 build_board.py <capdir> <out.excalidraw> <spec.json>...
"""
import base64, json, random, struct, sys, textwrap, time

capdir, out, *specs = sys.argv[1:]
journeys = [j for s in specs for j in json.load(open(s))["journeys"]]
JIDS = {j["id"] for j in journeys}

VARIANTS = {
    "sala": {"A": "Abas", "B": "Porta primeiro", "C": "Rostos"},
    "balcao": {"A": "Passo a passo", "B": "Formulário único", "C": "Cartões de família"},
    "lider": {"A": "Lista", "B": "Salas", "C": "Caixa de alertas"},
}
SIDE = {  # frame fill, card stroke, label
    "setup": ("#f3f0ff", "#7048e8", "Configuração: administração e Liderança do Kids"),
    "guardian": ("#ebfbee", "#2f9e44", "Responsável"),
    "team": ("#e7f5ff", "#1971c2", "Equipe e liderança"),
}
FONT = 2  # Helvetica: plain and readable
NOW = int(time.time() * 1000)
elements, files = [], {}
_n = 0


def uid(prefix):
    global _n
    _n += 1
    return f"{prefix}-{_n}"


def base(kind, x, y, w, h, **kw):
    e = {
        "id": kw.pop("id", None) or uid(kind), "type": kind, "x": x, "y": y, "width": w, "height": h,
        "angle": 0, "strokeColor": "#1e1e1e", "backgroundColor": "transparent", "fillStyle": "solid",
        "strokeWidth": 1, "strokeStyle": "solid", "roughness": 0, "opacity": 100, "groupIds": [],
        "frameId": None, "roundness": None, "seed": random.randint(1, 2**31), "version": 1,
        "versionNonce": random.randint(1, 2**31), "isDeleted": False, "boundElements": [],
        "updated": NOW, "link": None, "locked": False,
    }
    e.update(kw)
    elements.append(e)
    return e


def wrap(s, width, size):
    chars = max(10, int(width / (size * 0.52)))
    return "\n".join(textwrap.fill(p, chars) for p in s.split("\n"))


def text(x, y, s, size=16, width=None, color="#1e1e1e", **kw):
    s = wrap(s, width, size) if width else s
    lines = s.split("\n")
    w = width or max(len(l) for l in lines) * size * 0.55
    h = len(lines) * size * 1.25
    return base("text", x, y, w, h, text=s, originalText=s, fontSize=size, fontFamily=FONT,
                textAlign=kw.pop("align", "left"), verticalAlign="top", containerId=kw.pop("containerId", None),
                lineHeight=1.25, autoResize=width is None, strokeColor=color, **kw)


def jpeg_size(path):
    with open(path, "rb") as f:
        data = f.read()
    i = 2
    while i < len(data):
        marker, length = data[i + 1], struct.unpack(">H", data[i + 2:i + 4])[0]
        if 0xC0 <= marker <= 0xC2:
            h, w = struct.unpack(">HH", data[i + 5:i + 9])
            return w, h, data
        i += 2 + length
    raise ValueError(path)


def image(x, y, route, tela, v, width):
    w, h, data = jpeg_size(f"{capdir}/{route}--{tela}--{v}.jpg")
    fid = f"{route}-{tela}-{v}"
    files[fid] = {"mimeType": "image/jpeg", "id": fid, "created": NOW, "lastRetrieved": NOW,
                  "dataURL": "data:image/jpeg;base64," + base64.b64encode(data).decode()}
    hh = h * width / w
    base("image", x, y, width, hh, fileId=fid, status="saved", scale=[1, 1], crop=None)
    return hh


def arrow(a, b, label=None, color="#495057", width=2):
    """Bound arrow between two rectangles, leaving the side that faces the target."""
    ax, ay, aw, ah = a["x"], a["y"], a["width"], a["height"]
    bx, by, bw, bh = b["x"], b["y"], b["width"], b["height"]
    if bx >= ax + aw:  # target to the right
        p0, p1 = (ax + aw, ay + min(ah, bh) / 2 if by < ay + ah and by + bh > ay else ay + ah / 2), (bx, by + bh / 2)
        if by < ay + ah and by + bh > ay:
            p1 = (bx, p0[1])
    elif bx + bw <= ax:  # to the left
        p0, p1 = (ax, ay + ah / 2), (bx + bw, by + bh / 2)
    elif by >= ay + ah:  # below
        p0, p1 = (ax + aw / 2, ay + ah), (bx + bw / 2, by)
    else:  # above
        p0, p1 = (ax + aw / 2, ay), (bx + bw / 2, by + bh)
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]
    e = base("arrow", p0[0], p0[1], abs(dx), abs(dy), points=[[0, 0], [dx, dy]], strokeColor=color,
             strokeWidth=width, roundness={"type": 2}, lastCommittedPoint=None, startArrowhead=None,
             endArrowhead="arrow", elbowed=False,
             startBinding={"elementId": a["id"], "focus": 0, "gap": 6},
             endBinding={"elementId": b["id"], "focus": 0, "gap": 6})
    a["boundElements"].append({"id": e["id"], "type": "arrow"})
    b["boundElements"].append({"id": e["id"], "type": "arrow"})
    if label:
        t = text(p0[0] + dx / 2, p0[1] + dy / 2, label, 16, containerId=e["id"], align="center",
                 color=color)
        e["boundElements"].append({"id": t["id"], "type": "text"})
    return e


SETUP_VARIANTS = {"area": {"A": "A · Painel + abas", "B": "B · Menu lateral", "C": "C · Passo a passo"},
                  "area-nova": {"A": "A · Painel + abas", "B": "B · Menu lateral", "C": "C · Passo a passo"},
                  "ponto": {"A": "A · em diálogo", "B": "B · em página"}}


def variant_name(tela, v):
    if v == "x":
        return None
    if tela in SETUP_VARIANTS:
        return SETUP_VARIANTS[tela][v]
    for prefix, names in VARIANTS.items():
        if tela.startswith(prefix) or (prefix == "sala" and tela.startswith("retirada")):
            return f"{v} · {names[v]}"
    return None


# ── Layout constants ─────────────────────────────────────────────────────────
PHONE, WIDE, GAP_SHOT, PAD = 300, 640, 24, 24
GAP_X, GAP_Y = 170, 130


def card_size(step):
    wide = step.get("wide") or any(s[1].endswith("-desktop") or s[0] == "setup" for s in step["shots"])
    sw = WIDE if wide else PHONE
    n = len(step["shots"])
    w = n * sw + (n - 1) * GAP_SHOT + 2 * PAD
    hs = []
    for route, tela, v in step["shots"]:
        iw, ih, _ = jpeg_size(f"{capdir}/{route}--{tela}--{v}.jpg")
        hs.append(ih * sw / iw)
    why_h = len(wrap(step["why"], w - 2 * PAD, 17).split("\n")) * 17 * 1.25
    title_h = len(wrap(step["title"], w - 2 * PAD, 24).split("\n")) * 24 * 1.25
    var_h = 30 if any(v in "ABC" for _, _, v in step["shots"]) else 0
    return w, PAD + title_h + 14 + max(hs) + var_h + 14 + why_h + PAD, sw, title_h


def draw_card(x, y, step, side, size, fid):
    w, h, sw, title_h = size
    rect = base("rectangle", x, y, w, h, strokeColor=SIDE[side][1], backgroundColor="#ffffff",
                strokeWidth=2, roundness={"type": 3}, frameId=fid)
    pending = "PENDENTE" in step["title"]
    text(x + PAD, y + PAD, step["title"], 24, w - 2 * PAD, frameId=fid, color="#e03131" if pending else "#1e1e1e")
    if pending:
        rect["strokeColor"], rect["strokeWidth"] = "#e03131", 4
    iy = y + PAD + title_h + 14
    max_h = 0
    for i, (route, tela, v) in enumerate(step["shots"]):
        ix = x + PAD + i * (sw + GAP_SHOT)
        ih = image(ix, iy, route, tela, v, sw)
        elements[-1]["frameId"] = fid
        max_h = max(max_h, ih)
        name = variant_name(tela, v)
        if name and len(step["shots"]) > 1:
            text(ix, iy + ih + 6, name, 18, sw, color=SIDE[side][1], frameId=fid)
    var_h = 30 if any(v in "ABC" for _, _, v in step["shots"]) else 0
    text(x + PAD, iy + max_h + var_h + 14, step["why"], 17, w - 2 * PAD, color="#343a40", frameId=fid)
    return rect


def draw_journey(j, x, y):
    """Frame with the title, what it is about, and its steps on a grid. Returns (frame, height)."""
    fid = uid("frame")
    side = j["side"]
    sizes = {s["key"]: card_size(s) for s in j["steps"]}
    ncol = max(s["col"] for s in j["steps"]) + 1
    nrow = max(s["row"] for s in j["steps"]) + 1
    colw = [max([sizes[s["key"]][0] for s in j["steps"] if s["col"] == c and not s.get("wide")] or [0])
            for c in range(ncol)]
    rowh = [max([sizes[s["key"]][1] for s in j["steps"] if s["row"] == r] or [0]) for r in range(nrow)]
    grid_w = sum(colw) + GAP_X * (ncol - 1)
    grid_w = max(grid_w, max(sizes[s["key"]][0] for s in j["steps"]))
    inner_w = max(grid_w, 1100)
    pad = 60
    t = text(x + pad, y + pad, j["title"], 44, frameId=fid)
    tag = text(x + pad, y + pad + 62, SIDE[side][2], 20, color=SIDE[side][1], frameId=fid)
    about = text(x + pad, y + pad + 96, j["about"], 21, min(inner_w, 1500), color="#343a40", frameId=fid)
    gy = about["y"] + about["height"] + 60
    rects = {}
    for s in j["steps"]:
        cx = x + pad + sum(colw[: s["col"]]) + GAP_X * s["col"]
        cy = gy + sum(rowh[: s["row"]]) + GAP_Y * s["row"]
        rects[s["key"]] = draw_card(cx, cy, s, side, sizes[s["key"]], fid)
    for e in j["edges"]:
        a = arrow(rects[e[0]], rects[e[1]], e[2] if len(e) > 2 else None)
        a["frameId"] = fid
        if a["boundElements"]:
            for el in elements:
                if el["id"] == a["boundElements"][0]["id"]:
                    el["frameId"] = fid
    h = gy - y + sum(rowh) + GAP_Y * (nrow - 1) + pad
    w = inner_w + 2 * pad
    frame = base("frame", x, y, w, h, id=fid, name=j["title"], backgroundColor=SIDE[side][0],
                 strokeColor=SIDE[side][1])
    return frame, h


# ── Board header and overview map ────────────────────────────────────────────
X0, Y0 = 0, 0
text(X0, Y0, "Kids: check-in, chamada e retirada · todas as jornadas", 64)
text(X0, Y0 + 100,
     "Um quadro só com todas as telas dos três protótipos, organizadas por jornada: cada moldura é uma jornada, "
     "cada cartão é uma tela (ou um conjunto de opções lado a lado), cada seta é o gesto que leva de uma tela à "
     "outra. Roxo: configuração, o que a administração e a Liderança do Kids fazem antes e entre os cultos. Verde: o "
     "responsável no celular. Azul: a equipe e a liderança no dia do culto. Dados fictícios; nada é salvo.",
     24, 2200, color="#343a40")

GUIDE_Y = Y0 + 250
GUIDES = [
    ("Como ler", "#fff9db", "#f08c00", [
        "1. Comece pelo Mapa logo abaixo: ele mostra como as jornadas se ligam.",
        "2. Depois leia as molduras roxas na ordem 1 a 5: é a igreja se preparando.",
        "3. Então o verde (a família) e o azul (a equipe), que se encontram nas setas laranja.",
        "Cada cartão diz o que a pessoa vê e por quê. Os códigos entre parênteses são as decisões das notas de jornada: S = configuração, D = responsável, V = equipe.",
        "Onde está escrito \"decidido nesta revisão\" (ou na revisão das telas de configuração), uma decisão anterior mudou: por exemplo, a retirada é no ponto e a equipe escolhe a sala de quem não cabe em nenhuma.",
    ]),
    ("Quem é quem", "#f8f9fa", "#495057", [
        "Administração da igreja (ChurchAdmin): liga o check-in num ministério, cuida do cadastro e do telão.",
        "Liderança do Kids: os líderes de um ministério com check-in ligado, mais os admins. Cuidam de salas, pontos, crianças, visitantes e configurações, e veem tudo ao vivo.",
        "Equipe no culto: quem está escalado num turno do Kids (sala ou balcão). Só durante o turno.",
        "Responsável: pai, mãe ou outro adulto da Família, no celular. Não precisa ser membro da igreja.",
    ]),
    ("Palavras do quadro", "#f8f9fa", "#495057", [
        "Sala: um setor do ministério marcado como sala; abre sozinho com turno publicado.",
        "Ponto de check-in: lugar de chegada, com cartaz e QR; atende salas em ordem.",
        "Impressora virtual: página aberta num aparelho do ponto onde as etiquetas aparecem para imprimir. O módulo de impressão vem por último.",
        "Código de retirada: novo a cada check-in, no app e na etiqueta do responsável.",
        "Chamada: a sala chama o responsável no celular; sem resposta, o número vai para o telão.",
        "Vamos preparar o Kids: o passo a passo do que falta; some quando tudo está pronto. Nunca trava nada.",
        "Pedido para o telão: número enviado à projeção, que marca recebido, na tela e feito; a sala pode pedir de novo.",
    ]),
]
gx = X0
guide_h = 0
for title, fill, stroke, lines in GUIDES:
    gw = 720
    body = "\n".join(wrap(l, gw - 60, 20) for l in lines)
    bh = 90 + len(body.split("\n")) * 25 + 40
    base("rectangle", gx, GUIDE_Y, gw, bh, strokeColor=stroke, backgroundColor=fill, strokeWidth=2, roundness={"type": 3})
    text(gx + 30, GUIDE_Y + 28, title, 30, color=stroke)
    text(gx + 30, GUIDE_Y + 80, body, 20, gw - 60, color="#343a40")
    gx += gw + 40
    guide_h = max(guide_h, bh)

oy = GUIDE_Y + guide_h + 120
text(X0, oy, "Mapa: como as jornadas se ligam", 40)
oy += 80
boxes = {}
cols = {side: [j for j in journeys if j["side"] == side] for side in ["setup", "guardian", "team"]}
BW, BH, BGAP = 620, 120, 70
def map_box(x, y, w, j):
    side = j["side"]
    r = base("rectangle", x, y, w, BH, strokeColor=SIDE[side][1], backgroundColor=SIDE[side][0], strokeWidth=2,
             roundness={"type": 3}, link=None)
    t = text(x + 20, y + 20, wrap(j["title"], w - 40, 26), 26, containerId=r["id"], align="center")
    t["verticalAlign"] = "middle"
    t["width"], t["x"] = w - 40, x + 20
    r["boundElements"].append({"id": t["id"], "type": "text"})
    boxes[j["id"]] = r


# Setup is one row on top: it feeds both sides below.
SW, SGAP = 440, 60
text(X0, oy, SIDE["setup"][2], 28, color=SIDE["setup"][1])
for i, j in enumerate(cols["setup"]):
    map_box(X0 + i * (SW + SGAP), oy + 60, SW, j)
sides_y = oy + 60 + BH + 220
for ci, side in enumerate(["guardian", "team"]):
    text(X0 + ci * (BW + 600), sides_y - 60, SIDE[side][2], 28, color=SIDE[side][1])
    for i, j in enumerate(cols[side]):
        map_box(X0 + ci * (BW + 600), sides_y + i * (BH + BGAP), BW, j)
for j in journeys:
    for l in j.get("links", []):
        if l["to"] in boxes:
            same = SIDE[j["side"]] == SIDE[next(k for k in journeys if k["id"] == l["to"])["side"]]
            arrow(boxes[j["id"]], boxes[l["to"]], l.get("label"), "#868e96" if same else "#e8590c",
                  2 if same else 3)
overview_h = sides_y - oy + max(len(cols["guardian"]), len(cols["team"])) * (BH + BGAP) + 20
text(X0, oy + overview_h + 10, "Setas laranja: onde uma parte se liga à outra (a configuração liga a família e a equipe; a família e a equipe se encontram no culto). Setas cinza: dentro da mesma parte.", 22, color="#e8590c")

# ── Journeys, guardian then team, stacked ────────────────────────────────────
y = oy + overview_h + 140
for j in cols["setup"] + cols["guardian"] + cols["team"]:
    _, h = draw_journey(j, X0, y)
    y += h + 160

missing = [l["to"] for j in journeys for l in j.get("links", []) if l["to"] not in JIDS]
if missing:
    print("links to unknown journeys:", sorted(set(missing)))
board = {"type": "excalidraw", "version": 2, "source": "https://excalidraw.com", "elements": elements,
         "appState": {"viewBackgroundColor": "#ffffff", "gridSize": None}, "files": files}
json.dump(board, open(out, "w"), ensure_ascii=False)
print(f"{len(elements)} elements, {len(files)} images, {len(journeys)} journeys")
