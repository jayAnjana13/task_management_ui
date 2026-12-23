import axios, {
  AxiosInstance,
  AxiosError,
  InternalAxiosRequestConfig,
} from "axios";
import { storage } from "./utils";

const API_URL = process.env.NEXT_PUBLIC_API_URL;

// Create axios instance
const api: AxiosInstance = axios.create({
  baseURL: API_URL,
  headers: {
    "Content-Type": "application/json",
  },
  timeout: 30000,
});

// Request interceptor to add auth token
api.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const token = storage.get("accessToken");
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error),
);

// Auth endpoints report bad credentials with 401; that is not an expired session
const AUTH_ENDPOINTS = ["/auth/login", "/auth/register", "/auth/refresh-token"];
const PUBLIC_PATHS = ["/login", "/register"];

let refreshPromise: Promise<string> | null = null;

// Concurrent 401s share one refresh request
function refreshAccessToken(refreshToken: string): Promise<string> {
  if (!refreshPromise) {
    refreshPromise = axios
      .post(`${API_URL}/auth/refresh-token`, { refreshToken })
      .then((response) => {
        const { accessToken, refreshToken: newRefreshToken } =
          response.data.data;
        storage.set("accessToken", accessToken);
        storage.set("refreshToken", newRefreshToken);
        return accessToken as string;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

// Clears every trace of the session
function endSession(): void {
  storage.remove("accessToken");
  storage.remove("refreshToken");
  storage.remove("auth-storage");

  if (
    typeof window !== "undefined" &&
    !PUBLIC_PATHS.includes(window.location.pathname)
  ) {
    window.location.href = "/login";
  }
}

// Response interceptor for error handling and token refresh
api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & {
      _retry?: boolean;
    };

    const isAuthEndpoint = AUTH_ENDPOINTS.some((endpoint) =>
      originalRequest?.url?.includes(endpoint),
    );

    // Handle 401 errors (token expired)
    if (
      error.response?.status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !isAuthEndpoint
    ) {
      originalRequest._retry = true;

      const refreshToken = storage.get("refreshToken");
      if (!refreshToken) {
        endSession();
        return Promise.reject(error);
      }

      let accessToken: string;
      try {
        accessToken = await refreshAccessToken(refreshToken);
      } catch (refreshError) {
        endSession();
        return Promise.reject(refreshError);
      }

      // A failure of the retried request is not a session failure
      if (originalRequest.headers) {
        originalRequest.headers.Authorization = `Bearer ${accessToken}`;
      }
      return api(originalRequest);
    }

    return Promise.reject(error);
  },
);

export { api };

// Error helper
export function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const axiosError = error as AxiosError<{ error?: { message: string } }>;
    return axiosError.response?.data?.error?.message || error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "An unexpected error occurred";
}

// Type-safe API request helper
export async function apiRequest<T>(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  url: string,
  data?: any,
): Promise<T> {
  const response = await api.request<{ data: T }>({
    method,
    url,
    data,
  });
  return response.data.data;
}
