import type { CrossEncoderReranker, DenseEmbeddingProvider } from './onDeviceDenseRetrieval';

export interface AndroidNativeModelHealth {
  success: boolean;
  embeddingGemmaInstalled: boolean;
  qwenRerankerInstalled: boolean;
}

export interface AndroidNativeModelBridge extends DenseEmbeddingProvider, CrossEncoderReranker {
  health(): Promise<AndroidNativeModelHealth>;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

function checkedBaseUrl(value: string): string {
  const normalized = value.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(normalized)) throw new Error('Android native model bridge requires an HTTP(S) loopback URL.');
  return normalized;
}

export function createAndroidNativeModelBridge(
  baseUrl: string,
  fetcher: FetchLike = fetch,
): AndroidNativeModelBridge {
  const base = checkedBaseUrl(baseUrl);

  async function post(path: string, payload: Record<string, string>): Promise<Record<string, unknown>> {
    const response = await fetcher(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = await response.json() as Record<string, unknown>;
    if (!response.ok || body.success !== true) {
      throw new Error(typeof body.error === 'string' ? body.error : `Native model request failed with HTTP ${response.status}.`);
    }
    return body;
  }

  return {
    async health() {
      const response = await fetcher(`${base}/health`);
      const body = await response.json() as Record<string, unknown>;
      if (!response.ok || body.success !== true) throw new Error('Android native model bridge health check failed.');
      return {
        success: true,
        embeddingGemmaInstalled: body.embeddingGemmaInstalled === true,
        qwenRerankerInstalled: body.qwenRerankerInstalled === true,
      };
    },
    async embedQuery(text: string) {
      const body = await post('/embedding', { input: text });
      if (!Array.isArray(body.embedding) || !body.embedding.every(value => typeof value === 'number' && Number.isFinite(value))) {
        throw new Error('EmbeddingGemma returned an invalid embedding payload.');
      }
      return body.embedding as number[];
    },
    async embedDocument(text: string) {
      const body = await post('/embedding', { input: text });
      if (!Array.isArray(body.embedding) || !body.embedding.every(value => typeof value === 'number' && Number.isFinite(value))) {
        throw new Error('EmbeddingGemma returned an invalid embedding payload.');
      }
      return body.embedding as number[];
    },
    async score(query: string, document: string) {
      const body = await post('/rerank', { query, document });
      if (typeof body.score !== 'number' || !Number.isFinite(body.score) || body.score < 0 || body.score > 1) {
        throw new Error('Qwen3 Reranker returned an invalid relevance probability.');
      }
      return body.score;
    },
  };
}
