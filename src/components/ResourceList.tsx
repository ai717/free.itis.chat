import React, { useState, useMemo, useEffect, useRef } from 'react';
import type { ResourceItem, CategoryMeta } from '../types';
import { ResourceListItem } from './ResourceListItem';
import { AdsterraNativeBanner } from './AdsterraAd';
import { Search, Tag, ShieldCheck, AlertTriangle, ArrowUpDown, Sparkles, Code, ArrowDownAZ, Dices } from 'lucide-react';
import { useCurrentLang } from '../utils/i18n';
import { scoreResource } from '../utils/score';
import { sampleFeaturedResources } from '../utils/featuredSampler';

export type SortOption = 'recommended' | 'starred' | 'opensource' | 'name-asc';

interface ResourceListProps {
  resources: ResourceItem[];
  categories?: CategoryMeta[];
  groupByCategory?: boolean;
  activeCategory?: string;
  enableShuffle?: boolean;
}

export const ResourceList: React.FC<ResourceListProps> = ({
  resources,
  categories = [],
  groupByCategory = false,
  activeCategory,
  enableShuffle = false,
}) => {
  const [lang] = useCurrentLang();
  const [currentResources, setCurrentResources] = useState<ResourceItem[]>(resources);
  const [filterQuery, setFilterQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'verified' | 'warning'>('all');
  const [sortBy, setSortBy] = useState<SortOption>('recommended');
  const [isShuffling, setIsShuffling] = useState(false);
  const poolRef = useRef<ResourceItem[] | null>(null);

  // Sync resources if parent changes (e.g. category change)
  useEffect(() => {
    if (!enableShuffle) {
      setCurrentResources(resources);
    }
  }, [resources, enableShuffle]);

  // Client-side dynamic random pool shuffle on mount for home page
  useEffect(() => {
    if (!enableShuffle) return;

    let isMounted = true;
    const fetchPoolAndRotate = async () => {
      try {
        const res = await fetch('/featured-pool.json');
        if (!res.ok) return;
        const pool: ResourceItem[] = await res.json();
        if (!isMounted || !Array.isArray(pool) || pool.length === 0) return;
        poolRef.current = pool;

        // Perform client-side random shuffle so every visitor/refresh gets a fresh batch!
        const freshSample = sampleFeaturedResources(pool, 100);
        setCurrentResources(freshSample);
      } catch (e) {
        console.error('Failed to load featured pool', e);
      }
    };

    fetchPoolAndRotate();

    return () => {
      isMounted = false;
    };
  }, [enableShuffle]);

  // Handle manual "Shuffle 100" button click
  const handleShuffle = async () => {
    if (isShuffling) return;
    setIsShuffling(true);

    try {
      let pool = poolRef.current;
      if (!pool || pool.length === 0) {
        const res = await fetch('/featured-pool.json');
        if (res.ok) {
          pool = await res.json();
          poolRef.current = pool;
        }
      }

      if (pool && pool.length > 0) {
        const freshSample = sampleFeaturedResources(pool, 100);
        setCurrentResources(freshSample);
      }
    } catch (e) {
      console.error('Shuffle error', e);
    } finally {
      setTimeout(() => {
        setIsShuffling(false);
      }, 400);
    }
  };

  // Reset selected tag when language switches so obsolete tags don't stick
  useEffect(() => {
    setSelectedTag(null);
  }, [lang]);

  // Popular tags (reactively localized)
  const popularTags = useMemo(() => {
    const counts = new Map<string, number>();
    currentResources.forEach((r) => {
      const tagsList = lang === 'en' && r.tagsEn ? r.tagsEn : r.tags;
      tagsList.forEach((t) => counts.set(t, (counts.get(t) || 0) + 1));
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 16)
      .map(([tag]) => tag);
  }, [currentResources, lang]);

  // Filter and sort items
  const filteredItems = useMemo(() => {
    const q = filterQuery.toLowerCase().trim();
    // 1. Filter
    const matched = currentResources.filter((item) => {
      const itemTags = lang === 'en' && item.tagsEn ? item.tagsEn : item.tags;
      if (selectedTag && !itemTags.includes(selectedTag) && !item.tags.includes(selectedTag)) {
        return false;
      }
      if (statusFilter !== 'all' && item.safeguardStatus !== statusFilter) return false;
      if (!q) return true;

      const desc = (lang === 'en' && item.descriptionEn ? item.descriptionEn : item.description).toLowerCase();
      const allTagsStr = [...item.tags, ...(item.tagsEn || [])].join(' ').toLowerCase();

      return (
        item.name.toLowerCase().includes(q) ||
        desc.includes(q) ||
        item.url.toLowerCase().includes(q) ||
        allTagsStr.includes(q)
      );
    });

    // 2. Sort deterministically
    return matched.slice().sort((a, b) => {
      if (sortBy === 'recommended') {
        const scoreDiff = scoreResource(b) - scoreResource(a);
        if (scoreDiff !== 0) return scoreDiff;
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      }
      if (sortBy === 'starred') {
        const aStar = (a.isStarred || a.featured) ? 1 : 0;
        const bStar = (b.isStarred || b.featured) ? 1 : 0;
        if (bStar !== aStar) return bStar - aStar;
        const scoreDiff = scoreResource(b) - scoreResource(a);
        if (scoreDiff !== 0) return scoreDiff;
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      }
      if (sortBy === 'opensource') {
        const aGit = a.githubUrl ? 1 : 0;
        const bGit = b.githubUrl ? 1 : 0;
        if (bGit !== aGit) return bGit - aGit;
        const scoreDiff = scoreResource(b) - scoreResource(a);
        if (scoreDiff !== 0) return scoreDiff;
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      }
      if (sortBy === 'name-asc') {
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      }
      return 0;
    });
  }, [resources, filterQuery, selectedTag, statusFilter, lang, sortBy]);

  // Group by category if requested
  const groupedData = useMemo(() => {
    if (!groupByCategory || categories.length === 0) return null;
    const map = new Map<string, ResourceItem[]>();
    categories.forEach((cat) => map.set(cat.id, []));
    filteredItems.forEach((item) => {
      const list = map.get(item.category) || [];
      list.push(item);
      map.set(item.category, list);
    });
    return map;
  }, [filteredItems, groupByCategory, categories]);

  // Progressive infinite scroll pagination
  const INITIAL_PAGE_SIZE = 40;
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_PAGE_SIZE);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  // Reset pagination limit when filter or sort conditions change
  useEffect(() => {
    setVisibleLimit(INITIAL_PAGE_SIZE);
  }, [filterQuery, selectedTag, statusFilter, lang, sortBy]);

  const displayedItems = useMemo(() => {
    return filteredItems.slice(0, visibleLimit);
  }, [filteredItems, visibleLimit]);

  const hasMore = visibleLimit < filteredItems.length;

  // Continuous scroll observer (IntersectionObserver)
  useEffect(() => {
    if (!hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const first = entries[0];
        if (first && first.isIntersecting) {
          setVisibleLimit((prev) => Math.min(prev + INITIAL_PAGE_SIZE, filteredItems.length));
        }
      },
      { rootMargin: '400px 0px' }
    );

    const el = sentinelRef.current;
    if (el) observer.observe(el);

    return () => {
      if (el) observer.unobserve(el);
    };
  }, [hasMore, filteredItems.length]);

  // Fallback scroll listener
  useEffect(() => {
    if (!hasMore) return;
    const handleScroll = () => {
      const scrollHeight = document.documentElement.scrollHeight;
      const scrollTop = window.scrollY || document.documentElement.scrollTop;
      const clientHeight = window.innerHeight;
      if (scrollTop + clientHeight >= scrollHeight - 400) {
        setVisibleLimit((prev) => Math.min(prev + INITIAL_PAGE_SIZE, filteredItems.length));
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [hasMore, filteredItems.length]);

  return (
    <div className="w-full space-y-6">
      {/* Top Filter & Search Toolbar */}
      <div className="p-4 rounded-2xl bg-white dark:bg-white/[0.02] border border-slate-200 dark:border-white/10 space-y-3">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          {/* Quick Instant Search */}
          <div className="relative w-full sm:max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder={lang === 'en' ? 'Filter in real time by name, feature, or platform...' : '在当前列表中即时筛选名称、功能或标签...'}
              className="w-full bg-slate-50 dark:bg-black/40 text-xs sm:text-sm pl-9 pr-4 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:border-cyan-500/60 focus:bg-white transition-colors"
            />
            {filterQuery && (
              <button
                onClick={() => setFilterQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                ✕
              </button>
            )}
          </div>

          {/* Quick status & stats - Smooth horizontal scroll on mobile */}
          <div className="flex items-center gap-1.5 sm:gap-2 self-stretch sm:self-auto text-xs shrink-0 overflow-x-auto no-scrollbar py-0.5 touch-pan-x whitespace-nowrap">
            <button
              onClick={() => setStatusFilter('all')}
              className={`px-2.5 py-1.5 rounded-lg transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                statusFilter === 'all'
                  ? 'bg-slate-800 dark:bg-slate-700 text-white font-medium shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {lang === 'en' ? 'All' : '全部'} ({filteredItems.length})
            </button>
            <button
              onClick={() => setStatusFilter('verified')}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                statusFilter === 'verified'
                  ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/40 font-medium'
                  : 'text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" /> {lang === 'en' ? 'Verified Only' : '仅看验证'}
            </button>
            <button
              onClick={() => setStatusFilter('warning')}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                statusFilter === 'warning'
                  ? 'bg-amber-50 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 font-medium'
                  : 'text-slate-500 dark:text-slate-400 hover:text-amber-600 dark:hover:text-amber-400'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {lang === 'en' ? 'Warnings Only' : '仅看避坑'}
            </button>
          </div>
        </div>

        {/* Sort Controls Row - Responsive Horizontal Scroll on Mobile */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-slate-100 dark:border-white/[0.04]">
          <div className="flex items-center gap-1.5 text-xs overflow-x-auto no-scrollbar py-0.5 touch-pan-x w-full sm:w-auto">
            <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1 mr-1 text-[11px] font-medium shrink-0 whitespace-nowrap">
              <ArrowUpDown className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
              {lang === 'en' ? 'Sort By:' : '排序:'}
            </span>
            <div className="inline-flex rounded-xl bg-slate-100 dark:bg-white/[0.03] p-0.5 border border-slate-200/80 dark:border-white/5 shrink-0 whitespace-nowrap">
              <button
                type="button"
                onClick={() => setSortBy('recommended')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                  sortBy === 'recommended'
                    ? 'bg-white dark:bg-slate-800 text-cyan-700 dark:text-cyan-300 font-semibold shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Sparkles className="w-3 h-3 text-amber-500" />
                {lang === 'en' ? 'Recommended' : '综合精选'}
              </button>
              <button
                type="button"
                onClick={() => setSortBy('starred')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                  sortBy === 'starred'
                    ? 'bg-white dark:bg-slate-800 text-cyan-700 dark:text-cyan-300 font-semibold shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span className="text-amber-500">⭐</span>
                {lang === 'en' ? 'Starred' : '金标必装'}
              </button>
              <button
                type="button"
                onClick={() => setSortBy('opensource')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                  sortBy === 'opensource'
                    ? 'bg-white dark:bg-slate-800 text-cyan-700 dark:text-cyan-300 font-semibold shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Code className="w-3 h-3 text-cyan-600 dark:text-cyan-400" />
                {lang === 'en' ? 'Open Source' : '开源优先'}
              </button>
              <button
                type="button"
                onClick={() => setSortBy('name-asc')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                  sortBy === 'name-asc'
                    ? 'bg-white dark:bg-slate-800 text-cyan-700 dark:text-cyan-300 font-semibold shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ArrowDownAZ className="w-3.5 h-3.5" />
                {lang === 'en' ? 'A - Z' : '字母'}
              </button>
            </div>
          </div>

          {/* Shuffle 100 Button (Homepage Only) */}
          {enableShuffle && (
            <button
              type="button"
              onClick={handleShuffle}
              disabled={isShuffling}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-cyan-700 dark:text-cyan-300 bg-cyan-50 hover:bg-cyan-100 dark:bg-cyan-500/10 dark:hover:bg-cyan-500/20 border border-cyan-300/80 dark:border-cyan-500/30 transition-all cursor-pointer shadow-xs active:scale-95 disabled:opacity-60 whitespace-nowrap shrink-0 self-start sm:self-auto"
              title={lang === 'en' ? 'Randomly pick another 100 tools from 1,865 starred gems' : '从全网 1,865 款高星宝藏中无感随机换一批 100 款'}
            >
              <Dices className={`w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 transition-transform duration-500 ${isShuffling ? 'rotate-180 scale-110' : ''}`} />
              <span>{lang === 'en' ? 'Shuffle 100' : '换一批 100 款'}</span>
            </button>
          )}
        </div>

        {/* Popular Tags Pills */}
        <div className="flex items-center gap-1.5 flex-wrap text-xs pt-2 border-t border-slate-100 dark:border-white/[0.03]">
          <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1 mr-1">
            <Tag className="w-3 h-3 text-cyan-600 dark:text-cyan-400" />
            {lang === 'en' ? 'Quick Filter:' : '快速过滤:'}
          </span>
          <button
            onClick={() => setSelectedTag(null)}
            className={`px-2 py-0.5 rounded transition-colors text-[11px] cursor-pointer ${
              selectedTag === null
                ? 'bg-cyan-50 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 font-semibold border border-cyan-200 dark:border-cyan-500/30'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {lang === 'en' ? 'All' : '全部'}
          </button>
          {popularTags.map((tag) => (
            <button
              key={tag}
              onClick={() => setSelectedTag(selectedTag === tag ? null : tag)}
              className={`px-2 py-0.5 rounded transition-colors text-[11px] cursor-pointer ${
                selectedTag === tag
                  ? 'bg-cyan-50 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 font-semibold border border-cyan-200 dark:border-cyan-500/30'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 bg-slate-100 dark:bg-white/[0.02]'
              }`}
            >
              #{tag}
            </button>
          ))}
        </div>
      </div>

      {/* Content Rendering: Grouped or Single Flat List */}
      {filteredItems.length === 0 ? (
        <div className="text-center py-16 px-4 rounded-2xl bg-white dark:bg-white/[0.01] border border-slate-200 dark:border-white/10">
          <p className="text-slate-500 dark:text-slate-400 text-sm">
            {lang === 'en' ? 'No matching resources found' : '没有匹配到任何符合条件的资源'}
          </p>
          <button
            onClick={() => {
              setFilterQuery('');
              setSelectedTag(null);
              setStatusFilter('all');
            }}
            className="mt-3 px-4 py-1.5 rounded-lg text-xs font-medium text-cyan-700 dark:text-cyan-400 bg-cyan-50 dark:bg-cyan-500/10 hover:bg-cyan-100 dark:hover:bg-cyan-500/20 border border-cyan-200 dark:border-cyan-500/20 cursor-pointer"
          >
            {lang === 'en' ? 'Reset all filters' : '清空所有筛选条件'}
          </button>
        </div>
      ) : groupByCategory && groupedData ? (
        /* Wiki Style Grouped List (FMHY.net Style) */
        <div className="space-y-10">
          {categories.map((cat) => {
            const items = groupedData.get(cat.id) || [];
            if (items.length === 0) return null;
            return (
              <section key={cat.id} id={cat.id} className="scroll-mt-24 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-white/10">
                  <div className="flex items-center gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-cyan-500"></span>
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                      <a href={`#${cat.id}`} className="hover:text-cyan-600 dark:hover:text-cyan-400 transition-colors">
                        {lang === 'en' ? cat.enName : cat.name}
                      </a>
                      {lang === 'zh' && (
                        <span className="text-xs font-mono font-normal text-slate-500 dark:text-slate-400">
                          ({cat.enName})
                        </span>
                      )}
                    </h2>
                  </div>
                  <span className="text-xs font-mono text-slate-600 dark:text-slate-400 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                    {lang === 'en' ? `${items.length} items` : `${items.length} 条收录`}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {lang === 'en' && cat.descriptionEn ? cat.descriptionEn : cat.description}
                </p>

                <div className="space-y-2 mt-3">
                  {items.map((item) => (
                    <ResourceListItem key={item.id} item={item} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        /* Flat Dense List with Progressive Continuous Scroll */
        <div className="space-y-2">
          {displayedItems.map((item, idx) => {
            const position = idx + 1;
            const slotIndex = Math.floor(position / 30);
            const showNativeAd = position % 30 === 0 && slotIndex >= 1 && slotIndex <= 3;

            return (
              <React.Fragment key={item.id}>
                <ResourceListItem item={item} />
                {showNativeAd && <AdsterraNativeBanner slotIndex={slotIndex} />}
              </React.Fragment>
            );
          })}

          {/* Continuous Scroll Sentinel & Loading Indicator */}
          {hasMore && (
            <div ref={sentinelRef} className="pt-6 pb-4 flex flex-col items-center justify-center gap-2">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="w-2 h-2 rounded-full bg-cyan-500 animate-ping" />
                <span>
                  {lang === 'en'
                    ? `Loading more... (Showing ${displayedItems.length} of ${filteredItems.length})`
                    : `向下滚动自动加载... (已展示 ${displayedItems.length} / ${filteredItems.length} 条)`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => Math.min(prev + INITIAL_PAGE_SIZE, filteredItems.length))}
                className="text-[11px] text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer"
              >
                {lang === 'en' ? 'Click to load next 40' : '点击手动加载下一批 40 条'}
              </button>
            </div>
          )}

          {!hasMore && filteredItems.length > INITIAL_PAGE_SIZE && (
            <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500 border-t border-slate-200/50 dark:border-white/5">
              {lang === 'en'
                ? `✓ All ${filteredItems.length} items loaded`
                : `✓ 已全部加载完毕（共 ${filteredItems.length} 条精选资源）`}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
