import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { formatAdminDateTime } from './types';
import type { AdminActivityLog } from '../../types';

interface ActivityLogsSectionProps {
  logs: AdminActivityLog[];
}

const CATEGORIES: Array<AdminActivityLog['category'] | 'all'> = [
  'all',
  'auth',
  'product',
  'category',
  'media',
  'inventory',
  'order',
  'content',
  'promotion',
  'settings',
];

export function ActivityLogsSection({ logs }: ActivityLogsSectionProps) {
  const [category, setCategory] = useState<string>('all');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((entry) => {
      if (category !== 'all' && entry.category !== category) return false;
      if (!q) return true;
      return (
        entry.summary.toLowerCase().includes(q) ||
        entry.action.toLowerCase().includes(q) ||
        entry.actor.toLowerCase().includes(q) ||
        (entry.targetId || '').toLowerCase().includes(q)
      );
    });
  }, [logs, category, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#57534E] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search summary, actor, or target ID..."
            className="w-full h-11 pl-9 pr-3 rounded-lg border border-[#E8DDCC] bg-white text-sm"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="h-11 px-3 rounded-lg border border-[#E8DDCC] bg-white text-sm text-[#263B32] capitalize"
        >
          {CATEGORIES.map((cat) => (
            <option key={cat} value={cat} className="capitalize">
              {cat === 'all' ? 'All Categories' : cat}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white border border-[#E8DDCC] rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <p className="py-12 text-center text-sm text-[#57534E]">No activity logs match your filter.</p>
        ) : (
          <div className="divide-y divide-[#E8DDCC]/70">
            {filtered.map((entry) => (
              <div
                key={entry.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm text-[#252525] font-medium">{entry.summary}</p>
                  <p className="text-[#57534E]">
                    <span className="capitalize font-semibold text-[#725B2C]">{entry.category}</span>{' '}
                    · {entry.actor}
                    {entry.targetId ? ` · ${entry.targetId}` : ''}
                  </p>
                </div>
                <span className="text-[#57534E] tabular-nums shrink-0">
                  {formatAdminDateTime(entry.timestamp)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
