import { API_BASE_URL } from './auth';

export async function orderRequest(path, payload) {
  const token = localStorage.getItem('partypops-token');
  const headers = new Headers();
  if (payload !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}/orders${path}`, {
      method: payload === undefined ? 'GET' : 'POST',
      headers,
      credentials: 'include',
      ...(payload !== undefined ? { body: JSON.stringify(payload) } : {}),
    });
  } catch (error) {
    throw new Error(`Unable to reach the order service. Check the API URL and backend deployment. ${error.message}`);
  }

  const contentType = response.headers.get('content-type') || '';
  const result = contentType.includes('application/json') ? await response.json() : null;
  if (!response.ok) {
    throw new Error(result?.message || `Order request failed (${response.status}).`);
  }
  if (!result) {
    throw new Error('The order service returned an unexpected response.');
  }

  return result;
}
