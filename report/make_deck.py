from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from PIL import Image

INK = RGBColor(0x1A, 0x1A, 0x1A); MUTED = RGBColor(0x6B, 0x6B, 0x6B)
BLUE = RGBColor(0x1F, 0x77, 0xB4); ORANGE = RGBColor(0xE8, 0x77, 0x2E)
LINE = RGBColor(0xD9, 0xD9, 0xD9); WHITE = RGBColor(0xFF, 0xFF, 0xFF)
FONT = "Calibri"

prs = Presentation()
prs.slide_width = Inches(13.333); prs.slide_height = Inches(7.5)
BLANK = prs.slide_layouts[6]
TOTAL = 10

def text(slide, x, y, w, h, s, size=18, bold=False, color=INK, align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame; tf.word_wrap = True; tf.vertical_anchor = anchor
    tf.margin_left = tf.margin_right = Inches(0.02)
    lines = s if isinstance(s, list) else [s]
    for i, line in enumerate(lines):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        p.space_after = Pt(6)
        r = p.add_run(); r.text = line
        r.font.size = Pt(size); r.font.bold = bold; r.font.color.rgb = color; r.font.name = FONT
    return tb

def header(slide, n, title, sub=None):
    text(slide, 0.6, 0.42, 12.1, 0.7, title, size=30, bold=True)
    if sub: text(slide, 0.6, 1.08, 12.1, 0.45, sub, size=16, color=MUTED)
    ln = slide.shapes.add_connector(1, Inches(0.6), Inches(1.6), Inches(12.73), Inches(1.6))
    ln.line.color.rgb = LINE; ln.line.width = Pt(1)
    text(slide, 11.7, 6.95, 1.0, 0.3, f"{n} / {TOTAL}", size=10, color=MUTED, align=PP_ALIGN.RIGHT)

def pic(slide, path, x, y, w, h):
    iw, ih = Image.open(path).size
    s = min(w / iw, h / ih)
    pw, ph = iw * s, ih * s
    slide.shapes.add_picture(path, Inches(x + (w - pw) / 2), Inches(y + (h - ph) / 2), Inches(pw), Inches(ph))

def bullets(slide, x, y, w, items, size=20):
    return text(slide, x, y, w, 4, items, size=size)

F = "figs/"; D = "figs/deck/"

# 1 title
s = prs.slides.add_slide(BLANK)
text(s, 0.9, 2.2, 11.5, 1.2, "HNSW and IVF-PQ", size=48, bold=True)
text(s, 0.9, 3.35, 11.5, 0.8, "Finding similar pictures: speed, memory and accuracy on CIFAR-10", size=22, color=MUTED)
text(s, 0.9, 5.6, 11.5, 0.5, "27 December 2026", size=16, color=MUTED)
ln = s.shapes.add_connector(1, Inches(0.9), Inches(4.45), Inches(4.5), Inches(4.45)); ln.line.color.rgb = INK; ln.line.width = Pt(1.5)

# 2 question and data
s = prs.slides.add_slide(BLANK)
header(s, 2, "The question", "Given one picture, which pictures in the collection look most like it?")
bullets(s, 0.6, 2.0, 4.6, ["1,000 pictures from CIFAR-10", "10 classes, 86 to 112 pictures each", "100 pictures kept aside as queries", "900 pictures in the database"], size=20)
pic(s, F + "fig_dataset_grid.png", 5.5, 1.85, 7.2, 4.9)

# 3 method
s = prs.slides.add_slide(BLANK)
header(s, 3, "From picture to vector", "The same vectors are used by both methods")
pic(s, F + "fig_pipeline.png", 0.6, 2.0, 12.1, 3.6)
bullets(s, 0.6, 5.8, 12.1, ["DINOv2-small gives 768 numbers per picture. Similar pictures get similar numbers.",
                             "Vectors are centred and scaled to length 1, then compared with squared distance."], size=18)

# 4 the two methods
s = prs.slides.add_slide(BLANK)
header(s, 4, "Two ways to search", "Each method looks at only part of the database")
for x, col, name, lines in [
    (0.6, BLUE, "HNSW", ["Pictures are linked in a layered graph.", "The search walks from link to link towards the query.", "Beam of 64 candidates on the bottom layer.", "Keeps the full 768 numbers of every picture."]),
    (6.9, ORANGE, "IVF-PQ", ["Pictures are grouped into about 30 boxes (k-means).", "Only the 8 closest boxes are opened.", "Each picture is stored as 16 bytes of codes.", "Distances come from a table of 16 lookups."]),
]:
    ln = s.shapes.add_connector(1, Inches(x), Inches(2.0), Inches(x + 5.8), Inches(2.0)); ln.line.color.rgb = col; ln.line.width = Pt(4)
    text(s, x, 2.2, 5.8, 0.6, name, size=26, bold=True, color=col)
    bullets(s, x, 2.95, 5.8, lines, size=20)

# 5 time
s = prs.slides.add_slide(BLANK)
header(s, 5, "Time per query", "IVF-PQ is fastest. Exact search grows fastest with the database size.")
pic(s, D + "deck_time.png", 0.6, 1.85, 8.2, 4.9)
bullets(s, 9.2, 2.3, 3.6, ["At 900 pictures:", "Exact: 0.85 ms", "HNSW: 0.44 ms", "IVF-PQ: 0.14 ms", "Mean of 100 queries, best of three runs each."], size=18)

# 6 recall
s = prs.slides.add_slide(BLANK)
header(s, 6, "Recall@10", "Share of the exact top ten that each method returns")
pic(s, D + "deck_recall.png", 0.6, 1.85, 8.2, 4.9)
bullets(s, 9.2, 2.3, 3.6, ["HNSW finds all ten exact answers for 89 of 100 queries.", "IVF-PQ does this for one query.", "Same-class share is close for both: 74% and 77%."], size=18)

# 7 trade-off
s = prs.slides.add_slide(BLANK)
header(s, 7, "Speed against accuracy", "Each dot is one setting. Higher and further left is better.")
pic(s, D + "deck_tradeoff.png", 0.6, 1.85, 8.2, 4.9)
bullets(s, 9.2, 2.3, 3.6, ["IVF-PQ levels off at 0.57 recall, whatever the setting.", "HNSW reaches 0.98 at the setting used (efSearch 64)."], size=18)

# 8 memory and build
s = prs.slides.add_slide(BLANK)
header(s, 8, "Memory and build", "The other side of the trade-off, at 900 pictures")
pic(s, D + "deck_memory_build.png", 0.6, 1.85, 7.6, 4.9)
bullets(s, 8.7, 2.3, 4.1, ["HNSW keeps the full vectors: about nine times the memory.", "IVF-PQ spends more time building the boxes and the codebooks."], size=18)

# 9 truck
s = prs.slides.add_slide(BLANK)
header(s, 9, "Worked example: a truck", "The first truck in the dataset, searched with both methods")
pic(s, F + "fig_truck_neighbours.png", 0.6, 1.85, 6.6, 4.9)
bullets(s, 7.6, 2.3, 5.2, ["Exact top ten includes the query itself.",
                            "HNSW: 10 of 10 exact answers, 192 distance checks, 1.00 ms.",
                            "IVF-PQ: 4 of 10 exact answers, 243 distance checks, 2.60 ms.",
                            "Both returned trucks only."], size=18)

# 10 comparison table
s = prs.slides.add_slide(BLANK)
header(s, 10, "Comparison", "Results at 900 pictures, mean of 100 queries, and the reason for each difference")
rows = [
    ("Measure", "HNSW", "IVF-PQ", "Reason"),
    ("Time per query", "0.44 ms", "0.14 ms", "One IVF check is 16 table lookups; one HNSW check is 768 multiply-adds"),
    ("Distance checks", "249", "274", "HNSW follows links; IVF-PQ scans the pictures in 8 opened boxes"),
    ("Recall@10", "0.98", "0.57", "IVF-PQ scores 16-byte codes and never re-checks the full vector"),
    ("Same class as query", "74%", "77%", "Both depend on the same DINOv2 vectors"),
    ("Index memory", "2.70 MB", "0.29 MB", "Full vectors (3,072 bytes each) against 16 bytes of codes"),
    ("Build time", "153 ms", "1,260 ms", "HNSW inserts one picture at a time; IVF-PQ runs k-means and codebook training"),
]
tbl = s.shapes.add_table(len(rows), 4, Inches(0.6), Inches(1.9), Inches(12.1), Inches(4.6)).table
widths = [2.6, 1.6, 1.6, 6.3]
for j, w in enumerate(widths): tbl.columns[j].width = Inches(w)
for i, r in enumerate(rows):
    for j, v in enumerate(r):
        c = tbl.cell(i, j); c.text = v
        c.fill.solid(); c.fill.fore_color.rgb = WHITE if i else RGBColor(0xF2, 0xF2, 0xF2)
        c.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = c.text_frame.paragraphs[0]; c.text_frame.word_wrap = True
        p.alignment = PP_ALIGN.LEFT if j in (0, 3) else PP_ALIGN.RIGHT
        for run in p.runs:
            run.font.size = Pt(16 if i else 15); run.font.name = FONT
            run.font.bold = (i == 0) or (j == 1 and i > 0 and False)
            run.font.color.rgb = (BLUE if j == 1 else ORANGE if j == 2 else INK) if i == 0 and j in (1, 2) else (INK if i else MUTED)
            if i == 0 and j == 0: run.font.color.rgb = MUTED
            if i and j == 3: run.font.size = Pt(14); run.font.color.rgb = INK
            if i and j in (1, 2): run.font.color.rgb = INK
text(s, 0.6, 6.6, 10.5, 0.4, "Use HNSW when memory allows and accuracy matters. Use IVF-PQ when memory is the limit.", size=15, color=MUTED)

prs.save("HNSW_vs_IVF-PQ_Slides.pptx")
print("saved", len(prs.slides._sldIdLst))
