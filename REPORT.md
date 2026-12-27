# HNSW and IVF-PQ: A Practical Algorithm Analysis

**Project scope:** compare two algorithms that solve approximate nearest-neighbor search for scene retrieval in an autonomous-driving context. This report distinguishes conceptual analysis, calculations, and paper-reported results.

## 1. The problem

Given database vectors representing scenes and a query vector, retrieve scene vectors near the query according to a selected distance metric. “Near” is exact in brute force search, but approximate indexes trade recall for query speed and memory. This comparison is not claiming that one method is universally better.

## 2. HNSW

Hierarchical Navigable Small World search builds a graph with multiple layers. A query enters from a top entry point, performs greedy descent through sparse upper layers, and performs a refined beam-style search on layer 0.

### Construction
For a new vector: choose a random maximum layer, greedily locate entry points in existing layers, link candidates on traversed layers, and prune links according to graph policies. The source presentation gives M = 16 and roughly six layers for one million vectors.

### Query idea
1. Start at an entry point on the top layer.
2. Move to closer neighbors until no improvement.
3. Drop to the next layer and repeat.
4. Search layer 0 with a larger candidate list and return the best top-k.

### Complexity
Exact construction/query bounds depend on graph model, implementation, and assumptions. A useful project-level characterization is:

| Operation | Conceptual expectation |
|---|---|
| Build | Near logarithmic hierarchy navigation with graph local-neighborhood work; practical cost is substantial |
| Search | Often described as around logarithmic in common regimes, with efSearch-dependent refinement |
| Insert | Greedy navigation plus local linking and pruning |
| Delete | Not a clean native operation in simple implementations; rebuild or marked-deletion/maintenance strategies may be needed |

The presentation warns that exact Delaunay-style assumptions do not make every practical graph analysis rigorous. Complexity should therefore be described as an empirical and approximate graph-search model rather than a guaranteed universal bound.

## 3. IVF-PQ

IVF-PQ combines coarse partitioning with product quantization. A coarse k-means quantizer assigns vectors to nlist inverted lists. Each vector is encoded by PQ: its dimensions are divided into subspaces, each subspace is represented by a learned codeword index, and query distances use asymmetric distance tables.

### Query idea
1. Train coarse centroids.
2. Assign database vectors to nearest coarse cells.
3. Encode vectors with learned PQ codebooks.
4. For a query, find the nearest nprobe coarse cells.
5. Compare compact codes through lookup tables.
6. Optionally rerank candidates using exact vectors.

With nlist = 1024 and nprobe = 8, an unbalanced random model would scan about 8/1024 = 0.78% of list population. This is a sketch, not a hardware timing result.

## 4. Memory and work

For N vectors of d dimensions:

- float32 full-vector memory: approximately 4Nd bytes.
- HNSW: full vectors plus graph metadata. A very simplified estimate is 4Nd + neighbor_id_bytes × edges.
- IVF-PQ: N × PQ bytes + learned codebooks + coarse centroid storage. A 128-D, 8-subspace example with one-byte indices is 8 bytes/vector plus centroids/codebooks.

The presentation’s 64 GB versus 30 GB claim for 200 million SIFT vectors is a source-based/illustrative comparison and should not be treated as a current universal result. Implementations, 32/64-bit graph IDs, float precision, overhead, reranking storage, and hardware differ.

## 5. Side-by-side factors

| Factor | HNSW | IVF-PQ |
|---|---|---|
| Main mechanism | Navigable graph | Coarse partitions + compressed codes |
| Recall control | efSearch, graph degree, construction quality | nprobe, PQ quality, reranking |
| Latency | Often strong for recall-heavy search | Fast scan of compact codes, with lookup cost |
| Memory | Full vectors plus links can be expensive | Compact codes are usually attractive |
| Accuracy | Graph traversal approximate; typically strong | Approximate distances and boundary misses |
| Updates | Insertions practical in many implementations; deletes/maintenance need care | Assignments/encoding are easier; centroids and codebooks may be stale |
| Tuning | M, efConstruction, efSearch, pruning policy | nlist, nprobe, subspaces, codeword count, reranking |
| Scaling | Distributed entry/top-layer congestion and graph locality can matter | List imbalance and retraining can matter |
| Hardware | Random graph access may hurt cache behavior | SIMD/table lookup and compact scans may suit batching |

## 6. Efficiency and failure modes

HNSW can have excellent recall/latency but memory grows with full vectors and links. Graph locality affects cache behavior and distributed operation. It can be sensitive to construction choices and top-level entry-point congestion.

IVF-PQ can fit far more vectors in memory, but coarse boundary mistakes can exclude true neighbors and uneven lists can produce hotspots. PQ distance estimates require reranking or sufficient nprobe for high recall. If distribution drifts, centroid/codebook retraining may be required.

## 7. Benchmark protocol (recommended)

To make a defensible experimental claim:

1. Use one fixed dataset, train/test split, and query set.
2. Freeze vectorization and distance metric.
3. Measure recall@1, recall@10, latency (p50/p95), throughput, peak memory, index build time, and update time.
4. Report CPU/GPU, RAM, implementation/library, compiler/runtime, thread count, warm-up, batch size, and hardware.
5. Tune multiple recall targets, not only one parameter point.
6. Reproduce multiple runs and report ranges.
7. Test distribution drift and insertion/deletion behavior.
8. Separate index memory from reranking and raw data memory.

No independent experiment is claimed in this report. Reported source values must not be compared if protocols, hardware, or datasets differ.

## 8. Conclusion

Choose HNSW when high recall and low latency are important and memory is available. Choose IVF-PQ when compressed fleet/server-scale storage is the dominant constraint and approximate distances plus an appropriate reranking policy are acceptable. The decision is workload-specific: use the recall target, memory budget, update pattern, hardware, and failure cost to decide.

## 9. Source notes

- Malkov & Yashunin, “Efficient and Robust Approximate Nearest Neighbor Search Using Hierarchical Navigable Small World Graphs,” IEEE TPAMI, 2020.
- Jégou, Douze & Schmid, “Product Quantization for Nearest Neighbor Search,” IEEE TPAMI, 2011.
- Original supplied presentation: PROJE_1_SUNUM.pptx.

This report’s formulas and UI estimates are simplified models for teaching and project analysis, not guarantees or independently reproduced benchmarks.
