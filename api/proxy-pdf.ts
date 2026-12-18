import { handleProxyPdf, type ApiRequest, type ApiResponse } from './_shared.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  await handleProxyPdf(req, res);
}
