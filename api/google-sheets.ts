import { handleGoogleSheets, type ApiRequest, type ApiResponse } from './_shared.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  await handleGoogleSheets(req, res);
}
