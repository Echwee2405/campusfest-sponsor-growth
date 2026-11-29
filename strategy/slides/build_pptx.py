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
LINE, HEAD_BG, TILE_BG, WHITE = RGBColor(0xE0, 0xE0, 0xDC), RGBColor(0xFF, 0xFF, 0xFF), RGBColor(0xEE, 0xF4, 0xFC), RGBColor(0xFF, 0xFF, 0xFF)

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
        c = next((CLASS_COLOR[k] for k in cls if k in CLASS_COLOR), MUTED if "muted" in cls else color)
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


BOX_BG = RGBColor(0xF5, 0xF7, 0xFA)


def write_box(slide, x, y, w, h, div, size):
    card(slide, x, y, w, h, BOX_BG, None)
    items = [it for it in box_content(div) if it[0] != "table"]
    tb = slide.shapes.add_textbox(Inches(x + 0.16), Inches(y + 0.12), Inches(w - 0.32), Inches(h - 0.24))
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
        t.rows[ri].height = Inches(0.3 if ri == 0 else row_h)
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


M, W = 0.55, 12.23
GAP = 0.25


def header(slide, sec, sub_y=1.18):
    textbox(slide, M, 0.42, W, 0.25, [runs(sec.find(class_="kicker"))], 10.5, BLUE, bold=True)
    textbox(slide, M, 0.62, W, 0.55, [runs(sec.find("h1"))], 26, INK, bold=True)
    textbox(slide, M, sub_y, W, 0.3, [runs(sec.find(class_="sub"))], 12, MUTED)


def footer(slide, sec):
    tb = textbox(slide, M, 6.85, W, 0.3, [], 10.5, MUTED)
    p = tb.text_frame.paragraphs[0]
    for k, span in enumerate(sec.find(class_="links").find_all("span", recursive=False)):
        for text, b, it, c, href, small in runs(span):
            r = p.add_run(); r.text = text
            r.font.name, r.font.size, r.font.bold = FONT, Pt(10.5), bool(b or href)
            r.font.color.rgb = DARK_BLUE if href else MUTED
            if href:
                r.hyperlink.address = href
        if k < 2:
            r = p.add_run(); r.text = "        "; r.font.size = Pt(10.5)
    textbox(slide, M, 7.13, W, 0.25, [runs(sec.find(class_="foot"))], 8, MUTED)


def three(slide, sec, y, h, widths, size):
    boxes = sec.find(class_="cols").find_all(class_="box", recursive=False)
    avail = W - GAP * (len(boxes) - 1); x = M; out = []
    for wv, b in zip(widths, boxes):
        bw = avail * wv / sum(widths); out.append((x, bw, b))
        x += bw + GAP
    return out


secs = soup.find_all("section")

# ---- slide 1 ----
s, sec = prs.slides.add_slide(BLANK), secs[0]
header(s, sec)
tw = (W - 2 * 0.19) / 3
for i, tile in enumerate(sec.find_all(class_="tile")):
    hl = "hl" in tile["class"]
    x = M + i * (tw + 0.19)
    card(s, x, 1.55, tw, 0.95, BLUE if hl else TILE_BG, None)
    col = WHITE if hl else INK
    tb = textbox(s, x + 0.18, 1.6, tw - 0.3, 0.88, [], 9, col)
    tf = tb.text_frame
    for k, (cls, sz, b) in enumerate((("lab", 10, False), ("v", 26, True), ("s", 10, False))):
        p = tf.paragraphs[0] if k == 0 else tf.add_paragraph()
        for text, rb, it, c, href, small in runs(tile.find(class_=cls)):
            r = p.add_run(); r.text = text
            r.font.name, r.font.size, r.font.bold = FONT, Pt(sz - (2 if small else 0)), b or rb
            r.font.color.rgb = col
cols = three(s, sec, 0, 0, [1, 1.25, 1], 12)
for idx in (0, 2):
    x, bw, b = cols[idx]
    write_box(s, x, 2.68, bw, 3.55, b, 12.5)
x, bw, b = cols[1]
card(s, x, 2.68, bw, 3.55, BOX_BG, None)
textbox(s, x + 0.16, 2.8, bw - 0.32, 0.35, [runs(b.find("h3"))], 13.5, DARK_BLUE, bold=True)
write_table(s, x + 0.16, 3.18, bw - 0.32, b.find("table"), 11, [2.4, 1.0, 0.8, 0.8], 0.33)
textbox(s, x + 0.16, 5.6, bw - 0.32, 0.55, [runs(b.find("p"))], 9.5, MUTED)
footer(s, sec)

# ---- slide 2 ----
s, sec = prs.slides.add_slide(BLANK), secs[1]
header(s, sec)
write_table(s, M, 1.6, W, sec.find("table", recursive=False), 10, [0.3, 5.8, 1.1, 0.8, 2.6, 0.9], 0.5)
for x, bw, b in three(s, sec, 0, 0, [1, 1, 1], 10.5):
    write_box(s, x, 5.45, bw, 0.95, b, 10.5)
footer(s, sec)

# ---- slide 3 ----
s, sec = prs.slides.add_slide(BLANK), secs[2]
header(s, sec)
write_table(s, M, 1.6, W, sec.find("table", recursive=False), 9.5, [2.0, 1.75, 0.6, 2.25, 2.25, 2.25], 0.6)
for x, bw, b in three(s, sec, 0, 0, [1, 1, 1], 10.5):
    write_box(s, x, 5.7, bw, 0.85, b, 10.5)
footer(s, sec)

prs.core_properties.author = "Himavarsha"
prs.core_properties.title = "CampusFest Sponsorship Strategy"
prs.save(OUT)
print("wrote", OUT)
