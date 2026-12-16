import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { RefreshCw, Search } from "lucide-react";
import toast from "react-hot-toast";

import { apiError } from "../auth";
import type { Paged } from "../../api/certificates";
import { btnGhost, inputClass, Pagination, Spinner, useDebounced } from "./ui";

export type StatusFilter = "current" | "active" | "inactive" | "archived" | "all";

export const statusTabs: { value: StatusFilter; label: string }[] = [
  { value: "current", label: "Not archived" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "archived", label: "Archived" },
  { value: "all", label: "All" },
];

/** Search + status filter + paging for one master table, always against the real API. */
export function useMasterList<T>(
  fetcher: (p: { page: number; pageSize: number; search?: string; status?: string }) => Promise<Paged<T>>,
  pageSize: number
) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("current");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paged<T> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const debounced = useDebounced(search);
  const seq = useRef(0);
  const fetchRef = useRef(fetcher);
  useEffect(() => { fetchRef.current = fetcher; });

  const reload = useCallback(async () => {
    const mine = ++seq.current;
    setLoading(true);
    try {
      const result = await fetchRef.current({ page, pageSize, search: debounced.trim() || undefined, status: status === "current" ? undefined : status });
      if (mine !== seq.current) return;
      setData(result);
      setError(null);
      // The last item of a page was archived / removed from the filter: go back one page.
      if (result.items.length === 0 && page > 1) setPage(page - 1);
    } catch (e) {
      if (mine === seq.current) setError(apiError(e, "Unable to load this list."));
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [page, pageSize, debounced, status]);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => setPage(1), [debounced, status]);

  return { search, setSearch, status, setStatus, page, setPage, data, loading, error, reload };
}

export function MasterToolbar({
  search, onSearch, status, onStatus, onReload, placeholder, children,
}: {
  search: string;
  onSearch: (v: string) => void;
  status: StatusFilter;
  onStatus: (v: StatusFilter) => void;
  onReload: () => void;
  placeholder: string;
  children?: ReactNode;
}) {
  return (
    <div className="space-y-3 rounded-xl border border-navy-950/5 bg-white p-4 shadow-sm">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1 lg:max-w-sm">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className={inputClass + " pl-9"} value={search} onChange={(e) => onSearch(e.target.value)} placeholder={placeholder} aria-label="Search" />
          </div>
          <button className={btnGhost + " !px-2.5"} onClick={onReload} aria-label="Refresh"><RefreshCw size={15} /></button>
        </div>
        {children}
      </div>
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Status filter">
        {statusTabs.map((t) => (
          <button
            key={t.value}
            role="tab"
            aria-selected={status === t.value}
            onClick={() => onStatus(t.value)}
            className={`rounded-full px-3 py-1 text-xs font-bold transition ${status === t.value ? "bg-navy-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function MasterBody<T>({
  list, empty, render, minCard = 280,
}: {
  list: ReturnType<typeof useMasterList<T>>;
  empty: ReactNode;
  render: (item: T) => ReactNode;
  minCard?: number;
}) {
  const { data, loading, error, page, setPage } = list;
  if (!data && loading) return <Spinner label="Loading…" />;
  if (error && !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center text-sm font-semibold text-red-700">
        {error}
        <div className="mt-3"><button className={btnGhost} onClick={list.reload}>Try again</button></div>
      </div>
    );
  }
  if (!data || data.total === 0) return <>{empty}</>;
  return (
    <div className={loading ? "opacity-60 transition" : "transition"}>
      <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${minCard}px), 1fr))` }}>
        {data.items.map(render)}
      </div>
      <Pagination page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
    </div>
  );
}

/** Runs a state-changing call, shows the server's message as a toast and refreshes the list. */
export async function runAction(fn: () => Promise<unknown>, success: string, reload: () => void, fallback = "That did not work.") {
  try {
    await fn();
    toast.success(success);
    reload();
    return true;
  } catch (e) {
    toast.error(apiError(e, fallback));
    return false;
  }
}

export function stateBadgeTone(item: { isArchived: boolean; isActive: boolean }) {
  return item.isArchived ? ({ tone: "slate", text: "Archived" } as const) : item.isActive ? ({ tone: "green", text: "Active" } as const) : ({ tone: "amber", text: "Inactive" } as const);
}
