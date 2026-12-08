import axios, { AxiosInstance } from 'axios';
import * as process from 'node:process';

export const axiosMain = axios.create({
  baseURL: process.env.MAIN_API_URL,
  headers: { 'Content-Type': 'application/json' }
});

axiosMain.interceptors.response.use(undefined, (error: unknown) => {
  if (
    axios.isAxiosError(error) &&
    error.response &&
    typeof (error.response.data as { isSuccess?: unknown })?.isSuccess ===
      'boolean'
  ) {
    return error.response;
  }
  return Promise.reject(error);
});

export const axiosExpress = axios.create({
  baseURL: process.env.EXPRESS_API_URL,
  headers: { 'Content-Type': 'application/json' }
});

export const axiosSupport = axios.create({
  baseURL: process.env.PYTHON_API_URL,
  headers: { 'Content-Type': 'application/json' }
});

export const axiosWeather = axios.create({
  baseURL: 'https://api.open-meteo.com/v1',
  headers: { 'Content-Type': 'application/json' }
});

export const axiosAbuseIPDB = axios.create({
  baseURL: 'https://api.abuseipdb.com/',
  headers: { Accept: 'application/json', Key: process.env.ABUSEIPDB_KEY! }
});

export const axiosSentinelOneAPNE = axios.create({
  baseURL: process.env.MDR_APNE_URL,
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${process.env.MDR_APNE_TOKEN}`
  }
});

export const axiosSentinelOneAPSE = axios.create({
  baseURL: process.env.MDR_APSE_URL,
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${process.env.MDR_APSE_TOKEN}`
  }
});

export const createAxiosGitHubEnterprise = (
  url: string,
  token: string
): AxiosInstance => {
  const { protocol, hostname } = new URL(url);
  return axios.create({
    baseURL: hostname.endsWith('.ghe.com')
      ? `${protocol}//api.${hostname}`
      : `${protocol}//${hostname}/api/v3`,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github.v3+json',
      'Content-Type': 'application/json'
    }
  });
};
