"""Editable PowerPoint copy of the 3-slide strategy deck.

Usage: python strategy/slides/build_pptx.py   (run build.py first; reads slides.html, writes ../Strategy.pptx)
Every element is a native text box or table, so the deck can be edited in PowerPoint or Google Slides.
Layout mirrors Strategy.pdf (13.333 x 7.5 in).
"""
from pathlib import Path

from bs4 import BeautifulSoup, NavigableString
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "Strategy.pptx"
FONT = "Calibri"
INK, MUTED, BLUE, DARK_BLUE = RGBColor(0x19, 0x19, 0x19), RGBColor(0x55, 0x55, 0x55), RGBColor(0x23, 0x70, 0xCD), RGBColor(0x0F, 0x4A, 0x96)
CLASS_COLOR = {"ok": RGBColor(0x0A, 0x7A, 0x1C), "warn": RGBColor(0x9A, 0x64, 0x00), "bad": RGBColor(0xC6, 0x2A, 0x2B)}
LINE, HEAD_BG, TILE_BG, WHITE = RGBColor(0xE0, 0xE0, 0xDC), RGBColor(0xF6, 0xF6, 0xF4), RGBColor(0xF3, 0xF7, 0xFD), RGBColor(0xFF, 0xFF, 0xFF)

soup = BeautifulSoup((HERE / "slides.html").read_text(encoding="utf-8"), "html.parser")
prs = Presentation()
prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
BLANK = prs.slide_layouts[6]


def runs(node, bold=False, italic=False, color=None, small=False):
    """Flatten inline HTML into (text, bold, italic, color, href, small) runs; <br> becomes a line break."""
    out = []
    for ch in node.children:
        if isinstance(ch, NavigableString):
            t = " ".join(str(ch).split(" ")).replace("\n", " ")
            if t:
                out.append((t, bold, italic, color, None, small))
            continue
        if ch.name == "br":
            out.append(("\n", bold, italic, color, None, small))
            continue
        cls = ch.get("class") or []
        c = next((CLASS_COLOR[k] for k in cls if k in CLASS_COLOR), color)
        if "S" in cls or "A" in cls:  # Sourced / Assumed tags
            out.append((" [" + ch.get_text() + "]", bold, italic, MUTED, None, True))
            continue
        if ch.name == "a":
            out.append((ch.get_text(), bold, italic, DARK_BLUE, ch["href"], small))
            continue
        out += runs(ch, bold or ch.name == "b", italic or ch.name == "i", c, small or "small" in cls)
    return out


def fill(tf, paragraphs, size, color=INK, bold=False, bullet=False, space_after=2):
    """paragraphs: list of run lists. Writes them into a text frame."""
    tf.word_wrap = True
    for i, rl in enumerate(paragraphs):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.space_after = Pt(space_after)
        first = True
        for text, b, it, c, href, small in rl:
            for j, piece in enumerate(text.split("\n")):
                if j:
                    p.add_line_break()
                if not piece:
                    continue
                if first:
                    piece = piece.lstrip()
                    first = False
                r = p.add_run()
                r.text = ("• " + piece) if bullet and r is p.runs[0] else piece
                f = r.font
                f.name, f.size, f.bold, f.italic = FONT, Pt(size - 1.2 if small else size), b or bold, it
                f.color.rgb = c or color
                if href:
                    r.hyperlink.address = href


def textbox(slide, x, y, w, h, paragraphs, size, color=INK, bold=False, bullet=False, anchor=MSO_ANCHOR.TOP, margin=0.0):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.vertical_anchor = anchor
    for side in ("margin_left", "margin_right", "margin_top", "margin_bottom"):
        setattr(tf, side, Inches(margin))
    fill(tf, paragraphs, size, color, bold, bullet)
    return tb


def card(slide, x, y, w, h, fillc=WHITE, line=LINE):
    from pptx.enum.shapes import MSO_SHAPE
    s = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
    s.adjustments[0] = 0.04
    s.fill.solid(); s.fill.fore_color.rgb = fillc
    if line is None:
        s.line.fill.background()
    else:
        s.line.color.rgb = line; s.line.width = Pt(0.75)
    s.shadow.inherit = False
    s.text_frame.text = ""
    return s


def box_content(div):
    """A .box: sequence of (kind, runs) for h3 headings, paragraphs and list items."""
    items = []
    for el in div.children:
        if isinstance(el, NavigableString) or el.name in (None,):
            continue
        if el.name == "h3":
            items.append(("h3", runs(el)))
        elif el.name == "ul":
            items += [("li", runs(li)) for li in el.find_all("li", recursive=False)]
        elif el.name == "p":
            items.append(("p", runs(el)))
        elif el.name == "table":
            items.append(("table", el))
    return items


def write_box(slide, x, y, w, h, div, size):
    card(slide, x, y, w, h)
    items = [it for it in box_content(div) if it[0] != "table"]
    tb = slide.shapes.add_textbox(Inches(x + 0.1), Inches(y + 0.07), Inches(w - 0.2), Inches(h - 0.14))
    tf = tb.text_frame; tf.word_wrap = True
    for side in ("margin_left", "margin_right", "margin_top", "margin_bottom"):
        setattr(tf, side, 0)
    first = True
    for kind, rl in items:
        p = tf.paragraphs[0] if first else tf.add_paragraph()
        if kind == "h3" and not first:
            p.space_before = Pt(5)
        first = False
        p.space_after = Pt(2)
        lead = "• " if kind == "li" else ""
        started = False
        for text, b, it, c, href, small in rl:
            for j, piece in enumerate(text.split("\n")):
                if j:
                    p.add_line_break()
                if not piece:
                    continue
                if not started:
                    piece = lead + piece.lstrip(); started = True
                r = p.add_run(); r.text = piece
                f = r.font; f.name = FONT
                if kind == "h3":
                    f.size, f.bold, f.color.rgb = Pt(size + 1.5), True, DARK_BLUE
                else:
                    f.size, f.bold, f.italic = Pt(size - 1.2 if small else size), b, it
                    f.color.rgb = c or INK


def write_table(slide, x, y, w, table, size, col_w=None, row_h=0.2):
    rows = table.find_all("tr")
    ncols = len(rows[0].find_all(["th", "td"]))
    shape = slide.shapes.add_table(len(rows), ncols, Inches(x), Inches(y), Inches(w), Inches(row_h * len(rows)))
    t = shape.table
    tblPr = shape._element.graphic.graphicData.tbl.tblPr
    tblPr.set("firstRow", "0"); tblPr.set("bandRow", "0")
    if col_w:
        tot = sum(col_w)
        for i, cw in enumerate(col_w):
            t.columns[i].width = Inches(w * cw / tot)
    for ri, tr in enumerate(rows):
        t.rows[ri].height = Inches(row_h)
        for ci, cell_el in enumerate(tr.find_all(["th", "td"])):
            cell = t.cell(ri, ci)
            head = cell_el.name == "th"
            cell.fill.solid(); cell.fill.fore_color.rgb = HEAD_BG if head else WHITE
            for side in ("margin_left", "margin_right"):
                setattr(cell, side, Inches(0.05))
            cell.margin_top = cell.margin_bottom = Inches(0.02)
            tf = cell.text_frame
            fill(tf, [runs(cell_el)], size - (0.6 if head else 0), MUTED if head else INK, False, space_after=0)
            if "n" in (cell_el.get("class") or []):
                for p in tf.paragraphs:
                    p.alignment = PP_ALIGN.RIGHT
    return shape


def header(slide, sec):
    textbox(slide, 0.45, 0.08, 12.4, 0.22, [runs(sec.find(class_="links"))], 8, MUTED)
    textbox(slide, 0.45, 0.34, 12.4, 0.25, [runs(sec.find(class_="kicker"))], 10, BLUE, bold=True)
    textbox(slide, 0.45, 0.56, 12.4, 0.5, [runs(sec.find("h1"))], 22, INK, bold=True)


def footer(slide, sec):
    textbox(slide, 0.45, 7.0, 12.4, 0.4, [runs(sec.find(class_="foot"))], 7.5, MUTED)


secs = soup.find_all("section")

# ---- slide 1 ----
s, sec = prs.slides.add_slide(BLANK), secs[0]
header(s, sec)
textbox(s, 0.45, 1.02, 12.4, 0.3, [runs(sec.find(class_="sub"))], 10.5, MUTED)
for i, tile in enumerate(sec.find_all(class_="tile")):
    hl = "hl" in tile["class"]
    x = 0.45 + i * (12.43 / 3)
    card(s, x, 1.35, 12.43 / 3 - 0.1, 0.78, BLUE if hl else TILE_BG, None)
    col = WHITE if hl else INK
    tb = textbox(s, x + 0.12, 1.4, 12.43 / 3 - 0.3, 0.7, [], 9, col)
    tf = tb.text_frame
    for k, (cls, sz, b) in enumerate((("lab", 8.5, False), ("v", 20, True), ("s", 8, False))):
        p = tf.paragraphs[0] if k == 0 else tf.add_paragraph()
        el = tile.find(class_=cls)
        for text, rb, it, c, href, small in runs(el):
            r = p.add_run(); r.text = text
            r.font.name, r.font.size, r.font.bold = FONT, Pt(sz - (1 if small else 0)), b or rb
            r.font.color.rgb = col
boxes = sec.find(class_="cols").find_all(class_="box", recursive=False)
widths = [1.05, 1.5, 1.0]; tot = sum(widths); gap = 0.18; avail = 12.43 - 2 * gap
xs, x = [], 0.45
for wv in widths:
    xs.append((x, avail * wv / tot)); x += avail * wv / tot + gap
write_box(s, xs[0][0], 2.25, xs[0][1], 4.65, boxes[0], 10)
write_box(s, xs[2][0], 2.25, xs[2][1], 4.65, boxes[2], 10)
# funnel box: heading, table, note
bx, bw = xs[1]
card(s, bx, 2.25, bw, 4.65)
textbox(s, bx + 0.1, 2.32, bw - 0.2, 0.45, [runs(boxes[1].find("h3"))], 11.5, DARK_BLUE, bold=True)
write_table(s, bx + 0.1, 2.8, bw - 0.2, boxes[1].find("table"), 9.2, [2.2, 0.8, 0.7, 0.7, 2.0], 0.3)
textbox(s, bx + 0.1, 5.75, bw - 0.2, 1.1, [runs(boxes[1].find("p"))], 9, MUTED)
footer(s, sec)

# ---- slide 2 ----
s, sec = prs.slides.add_slide(BLANK), secs[1]
header(s, sec)
textbox(s, 0.45, 1.0, 12.4, 0.55, [runs(sec.find(class_="sub"))], 9.5, MUTED)
write_table(s, 0.45, 1.6, 12.43, sec.find("table", recursive=False), 8.2, [0.3, 3.1, 2.3, 1.1, 0.6, 1.5, 2.7, 0.7], 0.2)
boxes = sec.find(class_="cols").find_all(class_="box", recursive=False)
w3 = [1, 1, 1.2]; avail = 12.43 - 2 * gap; x = 0.45
for wv, b in zip(w3, boxes):
    bw = avail * wv / sum(w3)
    write_box(s, x, 5.55, bw, 1.38, b, 9); x += bw + gap
footer(s, sec)

# ---- slide 3 ----
s, sec = prs.slides.add_slide(BLANK), secs[2]
header(s, sec)
textbox(s, 0.45, 1.02, 12.4, 0.4, [runs(sec.find(class_="sub"))], 9.5, MUTED)
write_table(s, 0.45, 1.5, 12.43, sec.find("table", recursive=False), 8.2, [2.1, 1.6, 0.6, 1.9, 1.9, 1.9], 0.2)
boxes = sec.find(class_="cols").find_all(class_="box", recursive=False)
x = 0.45; bw = (12.43 - 2 * gap) / 3
for b in boxes:
    write_box(s, x, 5.65, bw, 1.28, b, 9); x += bw + gap
footer(s, sec)

prs.core_properties.author = "Himavarsha"
prs.core_properties.title = "CampusFest Sponsorship Strategy"
prs.save(OUT)
print("wrote", OUT)
