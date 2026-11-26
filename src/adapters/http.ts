import axios from 'axios'

/** Minimal HTTP surface the adapters need — lets tests inject a fake without mocking modules. */
export type HttpPost = <T>(url: string, body: unknown, headers: Record<string, string>) => Promise<T>

export const axiosPost: HttpPost = async <T>(url: string, body: unknown, headers: Record<string, string>) => {
  const res = await axios.post<T>(url, body, { headers, timeout: 15_000 })
  return res.data
}
