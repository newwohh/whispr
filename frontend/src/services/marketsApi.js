import { backendBaseUrl } from "../constants/constants";

export async function marketsApi(path, { token, ...options } = {}) {
  const response = await fetch(backendBaseUrl.replace(/\/$/, "") + "/api/" + path, {
    ...options,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error || "The request could not be completed.");
    error.status = response.status;
    throw error;
  }
  return data;
}
