import { handleProxyMedia, type ApiRequest, type ApiResponse } from './_shared.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  await handleProxyMedia(req, res);
}
