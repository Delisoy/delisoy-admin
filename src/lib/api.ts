export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, { method, credentials: 'same-origin', headers: body === undefined ? undefined : { 'Content-Type':'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), cache:'no-store',signal:AbortSignal.timeout(10000) }).catch(()=>{throw new ApiError('Cannot connect to the workspace. Your changes have not been confirmed. Please try again.',503);});
  if(response.status === 204) return undefined as T;
  const result = await response.json();
  if(!response.ok) throw new ApiError(result.error?.message ?? 'Request failed.',response.status);
  return result.data as T;
}
