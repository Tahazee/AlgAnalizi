import json, numpy as np, matplotlib
import matplotlib.ticker
matplotlib.use("Agg")
import matplotlib.pyplot as plt
R = json.load(open(r"C:/Users/tahaz/AppData/Local/Temp/claude/s/509048291169/scratchpad/report/exp/results.json"))
OUT = r"C:/Users/tahaz/AppData/Local/Temp/claude/s/509048291169/scratchpad/report/figs/"
S = R["sizes"]; N = np.array([s["N"] for s in S])
plt.rcParams.update({"font.size": 9, "axes.edgecolor": "#222222", "axes.linewidth": 0.8,
                     "axes.spines.top": False, "axes.spines.right": False, "xtick.color": "#222222",
                     "ytick.color": "#222222", "axes.labelcolor": "#111111", "text.color": "#111111",
                     "legend.frameon": False, "savefig.dpi": 220})
W, H = 6.0, 3.4
def save(fig, name):
    fig.tight_layout(); fig.savefig(OUT + name); plt.close(fig)

# 1 search time vs N
fig, ax = plt.subplots(figsize=(W, H))
ax.plot(N, [s["exact"]["ms"] for s in S], "-", color="#111", marker="s", label="Exact (brute force)")
ax.plot(N, [s["hnsw"]["ms"] for s in S], "-", color="#111", marker="o", label="HNSW")
ax.plot(N, [s["ivf"]["ms"] for s in S], "--", color="#777", marker="^", label="IVF-PQ")
ax.set_xlabel("Pictures in the database (N)"); ax.set_ylabel("Mean search time per query (ms)")
ax.set_xscale("log"); ax.set_yscale("log"); ax.set_xticks(N); ax.set_xticklabels(N); ax.set_yticks([0.1, 0.2, 0.4, 0.8]); ax.set_yticklabels(["0.1", "0.2", "0.4", "0.8"]); ax.set_ylim(0.1, 1.0); ax.xaxis.set_minor_formatter(matplotlib.ticker.NullFormatter()); ax.yaxis.set_minor_formatter(matplotlib.ticker.NullFormatter())
ax.legend(); ax.grid(True, which="both", color="#e5e5e5", lw=0.6); save(fig, "fig_time_vs_n.png")

# 2 distance checks vs N
fig, ax = plt.subplots(figsize=(W, H))
ax.plot(N, [s["exact"]["ops"] for s in S], "-", color="#111", marker="s", label="Exact (brute force)")
ax.plot(N, [s["hnsw"]["ops"] for s in S], "-", color="#111", marker="o", label="HNSW")
ax.plot(N, [s["ivf"]["ops"] for s in S], "--", color="#777", marker="^", label="IVF-PQ")
ax.set_xlabel("Pictures in the database (N)"); ax.set_ylabel("Distance checks per query")
ax.set_xticks(N); ax.legend(); ax.grid(True, color="#e5e5e5", lw=0.6); save(fig, "fig_ops_vs_n.png")

# 3 recall vs N
fig, ax = plt.subplots(figsize=(W, H))
w = 0.36; x = np.arange(len(N))
b1 = ax.bar(x - w/2, [s["hnsw"]["recall"] for s in S], w, color="#111", label="HNSW")
b2 = ax.bar(x + w/2, [s["ivf"]["recall"] for s in S], w, color="#BBBBBB", edgecolor="#333", hatch="//", label="IVF-PQ")
for b in list(b1) + list(b2): ax.text(b.get_x() + b.get_width()/2, b.get_height() + 0.01, f"{b.get_height():.2f}", ha="center", fontsize=8)
ax.set_xticks(x); ax.set_xticklabels(N); ax.set_xlabel("Pictures in the database (N)")
ax.set_ylabel("Recall@10 (share of exact top 10 found)"); ax.set_ylim(0, 1.12); ax.legend(loc="upper right", ncol=2)
save(fig, "fig_recall_vs_n.png")

# 4 memory vs N
fig, ax = plt.subplots(figsize=(W, H))
mb = lambda k: np.array([s["mem_bytes"][k] for s in S]) / 1048576
ax.plot(N, mb("exact"), "-", color="#111", marker="s", label="Full vectors (exact search needs these)")
ax.plot(N, mb("hnsw"), "-", color="#111", marker="o", label="HNSW index (vectors + links)")
ax.plot(N, mb("ivf"), "--", color="#777", marker="^", label="IVF-PQ index (codes + boxes)")
ax.set_xlabel("Pictures in the database (N)"); ax.set_ylabel("Memory (MB)")
ax.set_xticks(N); ax.legend(); ax.grid(True, color="#e5e5e5", lw=0.6); save(fig, "fig_memory_vs_n.png")

# 5 build time
fig, ax = plt.subplots(figsize=(W, H))
x = np.arange(len(N))
b1 = ax.bar(x - w/2, [s["build_ms"]["hnsw"] for s in S], w, color="#111", label="HNSW")
b2 = ax.bar(x + w/2, [s["build_ms"]["ivf"] for s in S], w, color="#BBBBBB", edgecolor="#333", hatch="//", label="IVF-PQ")
for b in list(b1) + list(b2): ax.text(b.get_x() + b.get_width()/2, b.get_height() + 10, f"{b.get_height():.0f}", ha="center", fontsize=8)
ax.set_xticks(x); ax.set_xticklabels(N); ax.set_xlabel("Pictures in the database (N)")
ax.set_ylabel("Build time (ms, one-off)"); ax.legend(); save(fig, "fig_build_vs_n.png")

# 6 trade-off: recall vs time (HNSW ef sweep, IVF nprobe sweep)
sw = R["sweep"]
fig, ax = plt.subplots(figsize=(W, H))
ax.plot([p["ms"] for p in sw["hnsw"]], [p["recall"] for p in sw["hnsw"]], "-", color="#111", marker="o", label="HNSW (efSearch = 10 to 256)")
for p in sw["hnsw"]: ax.annotate(f"ef {p['ef']}", (p["ms"], p["recall"]), textcoords="offset points", xytext=(5, -10), fontsize=7.5)
ax.plot([p["ms"] for p in sw["ivf"]], [p["recall"] for p in sw["ivf"]], "--", color="#777", marker="^", label="IVF-PQ (nprobe = 1 to 32)")
for p in sw["ivf"]:
    if p["nprobe"] in (1, 4, 32): ax.annotate(f"np {p['nprobe']}", (p["ms"], p["recall"]), textcoords="offset points", xytext=(-22, -13) if p["nprobe"] == 1 else (4, 6), fontsize=7.5, color="#444")
ax.set_xscale("log"); ax.xaxis.set_minor_formatter(matplotlib.ticker.NullFormatter()); ax.set_xlabel("Mean search time per query (ms, log scale)"); ax.set_ylabel("Recall@10")
ax.set_ylim(0.4, 1.02); ax.legend(loc="lower right"); ax.grid(True, which="both", color="#e5e5e5", lw=0.6)
save(fig, "fig_tradeoff.png")

# 7 per-class recall
cls = ["airplane","automobile","bird","cat","deer","dog","frog","horse","ship","truck"]
fig, ax = plt.subplots(figsize=(W, 3.0))
x = np.arange(10)
ax.bar(x - w/2, S[-1]["hnsw"]["recall_by_class"], w, color="#111", label="HNSW")
ax.bar(x + w/2, S[-1]["ivf"]["recall_by_class"], w, color="#BBBBBB", edgecolor="#333", hatch="//", label="IVF-PQ")
ax.set_xticks(x); ax.set_xticklabels(cls, rotation=30, ha="right"); ax.set_ylabel("Recall@10"); ax.set_ylim(0, 1.1)
ax.legend(ncol=2, loc="upper right"); save(fig, "fig_class_recall.png")

# 8 same-class share vs N
fig, ax = plt.subplots(figsize=(W, H))
ax.plot(N, [s["exact"]["ms"]*0 + s["hnsw"]["same"] for s in S], "-", color="#111", marker="o", label="HNSW")
ax.plot(N, [s["ivf"]["same"] for s in S], "--", color="#777", marker="^", label="IVF-PQ")
ax.set_xlabel("Pictures in the database (N)"); ax.set_ylabel("Share of top 10 with the query's class")
ax.set_ylim(0, 1); ax.set_xticks(N); ax.legend(); ax.grid(True, color="#e5e5e5", lw=0.6); save(fig, "fig_same_class.png")
print("ok")
