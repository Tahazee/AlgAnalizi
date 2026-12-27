from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN

OUT = r"c:\Users\tahaz\.copilot\chats\86e3e8f3-6722-41e2-a43c-dcee0697523a\HNSW_vs_IVF-PQ.pptx"
prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)

PAPER = RGBColor(247,245,239); INK=RGBColor(32,35,31); MUTED=RGBColor(109,112,104)
GREEN=RGBColor(49,91,73); ORANGE=RGBColor(176,100,58); LINE=RGBColor(217,213,201); WHITE=RGBColor(255,255,255)

def textbox(slide,x,y,w,h,text,size=18,bold=False,color=INK,font="Georgia",align=None):
    box=slide.shapes.add_textbox(Inches(x),Inches(y),Inches(w),Inches(h))
    tf=box.text_frame; tf.clear(); tf.word_wrap=True
    p=tf.paragraphs[0]; p.text=text; p.font.name=font; p.font.size=Pt(size); p.font.bold=bold; p.font.color.rgb=color
    if align is not None: p.alignment=align
    return box

def slide(title,kicker=None):
    s=prs.slides.add_slide(prs.slide_layouts[6])
    bg=s.background.fill; bg.solid(); bg.fore_color.rgb=PAPER
    if kicker: textbox(s,.7,.35,11.8,.3,kicker.upper(),10,bold=True,color=MUTED,font="Arial")
    textbox(s,.7,.72,11.9,.65,title,30,bold=False,color=INK)
    ln=s.shapes.add_shape(1, Inches(.7), Inches(1.48), Inches(11.9), Inches(.012))
    ln.fill.solid(); ln.fill.fore_color.rgb=LINE; ln.line.fill.background()
    return s

def footer(s,n):
    textbox(s,.72,7.12,11.8,.18,f"{n:02d}",9,color=MUTED,font="Arial",align=PP_ALIGN.RIGHT)

def bullets(s,items,x=1,y=1.85,w=5.4,size=17):
    for i,t in enumerate(items):
        textbox(s,x,y+i*.78,w,.65,t,size,font="Arial",color=INK)

# 1
s=slide("HNSW or IVF-PQ?", "Algorithm analysis project")
textbox(s,.72,2.05,10.8,1.3,"Two ways to find approximate nearest scenes",44,color=INK)
textbox(s,.72,3.62,8.8,.8,"A practical comparison for scene retrieval",22,color=MUTED)
textbox(s,.72,6.34,11,.4,"HNSW · IVF-PQ · assumptions · trade-offs",12,bold=True,color=MUTED,font="Arial")
footer(s,1)

# 2
s=slide("The task is the same. The constraints are not.")
textbox(s,.8,1.9,11.7,.8,"Given scene vectors, retrieve database vectors that are close under a chosen distance metric.",23)
bullets(s,["We care about recall, latency and memory.","We also care about updates, drift and failure cost.","Neither method is universally best."],1,3.05,11.5,18)
footer(s,2)

# 3
s=slide("How HNSW thinks")
textbox(s,.8,1.85,5.5,.5,"A search walks down a graph.",24)
bullets(s,["Enter near the top.","Greedily move closer.","Drop one layer.","Refine on layer 0 with a candidate list."],.9,2.65,5.2,18)
textbox(s,7.05,2.15,4.8,.55,"HNSW",25,bold=True,color=GREEN)
textbox(s,7.05,2.85,4.7,1.7,"Full vectors + graph links\nConstruction quality matters\nefSearch controls the final search",18,font="Arial")
footer(s,3)

# 4
s=slide("How IVF-PQ thinks")
textbox(s,.8,1.85,5.7,.5,"A search visits only a few coarse regions.",24)
bullets(s,["Train coarse centroids.","Assign vectors to inverted lists.","Encode vectors with PQ codebooks.","Probe nprobe lists.","Optionally rerank exact candidates."],.9,2.65,5.35,17)
textbox(s,7.05,2.15,4.8,.55,"IVF-PQ",25,bold=True,color=ORANGE)
textbox(s,7.05,2.85,4.7,1.7,"Compact codes\nEstimated distances\nnprobe controls scope",18,font="Arial")
footer(s,4)

# 5
s=slide("Complexity is not one number")
cols=[("HNSW","Often logarithmic-style navigation in common regimes.","Work grows with efSearch and graph degree.","No universal guaranteed bound for all implementations."),
      ("IVF-PQ","Probe nprobe of nlist lists.","PQ lookup work depends on subspaces.","List size and imbalance affect scan cost.")]
for i,(name,a,b,c) in enumerate(cols):
    x=.8+i*6.15; c1=GREEN if i==0 else ORANGE
    textbox(s,x,1.85,5.7,.5,name,24,bold=True,color=c1)
    bullets(s,[a,b,c],x,2.75,5.5,17)
textbox(s,.8,6.18,11.7,.38,"Treat these as project-level models, not benchmark guarantees.",13,color=MUTED,font="Arial")
footer(s,5)

# 6
s=slide("Memory has two different shapes")
textbox(s,.8,1.85,5.6,.4,"HNSW",24,bold=True,color=GREEN)
textbox(s,.8,2.45,5.6,1.3,"Full vectors\n+ graph neighbor links\n+ implementation overhead",19,font="Arial")
textbox(s,6.95,1.85,5.6,.4,"IVF-PQ",24,bold=True,color=ORANGE)
textbox(s,6.95,2.45,5.6,1.3,"PQ codes\n+ centroids / codebooks\n+ optional reranking vectors",19,font="Arial")
textbox(s,.8,5.25,11.8,.7,"A useful simplified estimate:\nHNSW ≈ 4Nd + edge storage · IVF-PQ ≈ N × PQ bytes + training structures",15,font="Arial")
textbox(s,.8,6.25,11.8,.35,"Source presentation example: 64 GB vs 30 GB for 200M SIFT vectors—context-specific, not universal.",12,color=MUTED,font="Arial")
footer(s,6)

# 7
s=slide("The knobs change the answer")
table=[("Recall / accuracy","efSearch","nprobe + reranking"),
       ("Memory","M / links","PQ bytes"),
       ("Build","efConstruction","coarse + PQ training"),
       ("Updates","insertions; deletions need care","add codes; retraining may be needed"),
       ("Failure","top-level / graph locality","boundaries / list imbalance")]
textbox(s,.8,1.78,3.2,.35,"Factor",12,bold=True,color=MUTED,font="Arial")
textbox(s,4.15,1.78,3.2,.35,"HNSW",12,bold=True,color=GREEN,font="Arial")
textbox(s,8.05,1.78,4,.35,"IVF-PQ",12,bold=True,color=ORANGE,font="Arial")
for i,row in enumerate(table):
    y=2.35+i*.78
    textbox(s,.8,y,3.1,.55,row[0],15,bold=True,font="Arial")
    textbox(s,4.15,y,3.45,.55,row[1],15,font="Arial")
    textbox(s,8.05,y,4.1,.55,row[2],15,font="Arial")
footer(s,7)

# 8
s=slide("Where each method tends to fit")
textbox(s,.8,1.85,5.7,.45,"Choose HNSW when…",23,bold=True,color=GREEN)
bullets(s,["recall and low latency matter","memory is available","graph updates are manageable","query distribution is fairly stable"],.9,2.55,5.35,17)
textbox(s,6.95,1.85,5.7,.45,"Choose IVF-PQ when…",23,bold=True,color=ORANGE)
bullets(s,["index memory is the main constraint","billion-scale storage is central","retrieval can tolerate approximation","reranking or retraining is acceptable"],7.05,2.55,5.35,17)
footer(s,8)

# 9
s=slide("A fair experiment has to stay one experiment")
bullets(s,["Fix dataset, split, vectorization and distance.","Measure recall@k, p50/p95 latency, throughput.","Measure peak memory and build/update time.","Record CPU/GPU, RAM, library, threads and batch size.","Tune each method to several recall targets.","Repeat runs and test drift / insertions."],.9,1.78,11.7,18)
textbox(s,.9,6.15,11.6,.5,"No independent experiment is claimed here.",14,bold=True,color=MUTED,font="Arial")
footer(s,9)

# 10
s=slide("Bottom line")
textbox(s,.8,1.92,11.7,.8,"HNSW usually offers a strong recall/latency story.",29,bold=True,color=GREEN)
textbox(s,.8,3.05,11.7,.8,"IVF-PQ usually offers a stronger memory-scalability story.",29,bold=True,color=ORANGE)
textbox(s,.8,4.55,11.7,.95,"The final decision belongs to the recall target, memory budget, update pattern and hardware.",23)
textbox(s,.8,6.22,11.7,.35,"Sources: Malkov & Yashunin (2020); Jégou, Douze & Schmid (2011); supplied presentation.",11,color=MUTED,font="Arial")
footer(s,10)

prs.save(OUT)
print(OUT)
