import type { BackstageClient, HeadlessPage, Website } from "@antlur/backstage";

export function createBackstageClient(options: { token?: string; accountId?: string; baseURL?: string }): BackstageClient;
export function readSite<T = HeadlessPage>(
  client: Pick<BackstageClient, "website" | "pages">,
  loadPages?: () => Promise<T[]>,
): Promise<{ website: Website; pages: T[]; routePaths: string[] }>;

export const BACKSTAGE_REQUEST_CONCURRENCY: number;
export function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  task: (item: T) => Promise<R>,
): Promise<R[]>;

type Page = Pick<HeadlessPage, "id" | "pathname">;
export function normalizeRoutePath(value: string): string;
export function pageForCanonicalRoute<T extends Page>(path: string, resolution: unknown, pages: readonly T[]): T | null;
export function resolveCanonicalPageRoutes<T extends Page>(
  paths: readonly string[],
  pages: readonly T[],
  resolver: (path: string) => Promise<unknown>,
): Promise<{ pages: T[]; unhandledPaths: string[]; resolutions: { path: string; value: unknown }[] }>;
