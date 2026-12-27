import json, numpy as np, matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
R = json.load(open(r"C:/Users/tahaz/Documents/MACHINE LEARNING/AlgAnalysis/AlgAnalizi/report/data/experiment_results.json"))
OUT = r"C:/Users/tahaz/Documents/MACHINE LEARNING/AlgAnalysis/AlgAnalizi/report/figs/"
s = R["sizes"][-1]
h = np.array([q["recall"] for q in s["per_query_hnsw"]]); i = np.array([q["recall"] for q in s["per_query_ivf"]])
plt.rcParams.update({"font.size": 9, "axes.edgecolor": "#222222", "axes.linewidth": 0.8, "axes.spines.top": False,
                     "axes.spines.right": False, "savefig.dpi": 220, "font.family": "DejaVu Sans"})
fig, ax = plt.subplots(figsize=(6.0, 3.2))
bins = np.linspace(0, 1.05, 12)
ax.hist(h, bins=bins, color="#111", label=f"HNSW (mean {h.mean():.3f})", alpha=0.9)
ax.hist(i, bins=bins, color="#BBBBBB", edgecolor="#333", hatch="//", label=f"IVF-PQ (mean {i.mean():.3f})", alpha=0.9)
ax.set_xlabel("Recall@10 for one query"); ax.set_ylabel("Number of queries (of 100)")
ax.legend(); fig.tight_layout(); fig.savefig(OUT + "fig_recall_distribution.png"); plt.close(fig)

fig, ax = plt.subplots(figsize=(6.0, 3.0))
th = [q["ms"] for q in s["per_query_hnsw"]]; ti = [q["ms"] for q in s["per_query_ivf"]]
bp = ax.boxplot([th, ti], vert=False, widths=0.5, patch_artist=True, medianprops=dict(color="#111", linewidth=1.5),
                whiskerprops=dict(color="#333"), capprops=dict(color="#333"), flierprops=dict(marker=".", color="#555", markersize=4))
for patch, fc in zip(bp["boxes"], ["#DDDDDD", "#F2F2F2"]):
    patch.set_facecolor(fc); patch.set_edgecolor("#333")
ax.set_yticks([1, 2]); ax.set_yticklabels(["HNSW", "IVF-PQ"])
ax.set_xlabel("Time for one query (ms), best of three runs, 900 pictures")
fig.tight_layout(); fig.savefig(OUT + "fig_time_distribution.png"); plt.close(fig)
print("ok", round(h.mean(),3), round(i.mean(),3), round(np.median(th),3), round(np.median(ti),3), round(np.percentile(th,90),3), round(np.percentile(ti,90),3))
