export class AppError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}
export const notFound = (what = "Record") => new AppError(404, "not_found", `${what} not found`);
export const forbidden = (msg = "You do not have permission to do that") => new AppError(403, "forbidden", msg);
export const unauthorized = (msg = "Please sign in") => new AppError(401, "unauthorized", msg);
export const conflict = (msg: string) => new AppError(409, "conflict", msg);
export const badRequest = (msg: string, details?: unknown) => new AppError(400, "invalid", msg, details);
export const tooMany = () => new AppError(429, "rate_limited", "Too many attempts. Please wait a few minutes and try again.");
