// Runs the image model in the browser (DINOv2-small, from the Hugging Face hub).
// It turns a picture into a 768-number vector: the CLS token plus the mean of the patch tokens.
// Pictures that look alike, and show the same kind of thing, get close vectors.
// The dataset vectors were made with this same model and preprocessing (public/dataset/cifar10/dino.bin).
import { AutoModel, AutoProcessor, RawImage } from '@huggingface/transformers';

const MODEL = 'Xenova/dinov2-small';
let loading = null;

/* loads the model once; onProgress receives Hugging Face download events */
export function loadEmbedder(onProgress) {
  if (!loading) {
    loading = (async () => {
      const model = await AutoModel.from_pretrained(MODEL, { dtype: 'q8', progress_callback: onProgress });
      const processor = await AutoProcessor.from_pretrained(MODEL);
      return { model, processor };
    })().catch(err => { loading = null; throw err; });
  }
  return loading;
}

/* picture URL -> raw 768-number vector (not yet centred or scaled) */
export async function embedUrl(url, onProgress) {
  const { model, processor } = await loadEmbedder(onProgress);
  const img = await RawImage.fromURL(url);
  const h = (await model(await processor(img))).last_hidden_state;
  const [, T, C] = h.dims;
  const out = new Float32Array(2 * C);
  for (let c = 0; c < C; c++) out[c] = h.data[c];                       // CLS token
  for (let t = 1; t < T; t++) for (let c = 0; c < C; c++) out[C + c] += h.data[t * C + c] / (T - 1); // mean of patches
  return out;
}
