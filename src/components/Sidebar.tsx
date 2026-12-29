import {
  Activity,
  FileSliders,
  Globe,
  LayoutDashboard,
  PanelLeft,
  Wrench,
} from 'lucide-react';

export type NavTabId = 'dashboard' | 'proxies' | 'config' | 'connections' | 'tools';

interface SidebarProps {
  activeTab: NavTabId;
  onSelectTab: (tab: NavTabId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

const NAV_ITEMS: Array<{
  id: NavTabId;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: '總覽', icon: LayoutDashboard },
  { id: 'connections', label: '影子帳本', icon: Activity },
  { id: 'proxies', label: '狀態桶', icon: Globe },
  { id: 'config', label: '風控與通知', icon: FileSliders },
  { id: 'tools', label: '離線校準', icon: Wrench },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  collapsed,
  onToggleCollapse,
}: SidebarProps) {
  return (
    <aside
      className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-slate-900/[0.08] bg-white transition-[width,background-color,border-color] duration-250 ease-out dark:border-white/[0.06] dark:bg-[#0F1219] lg:flex ${
        collapsed ? 'w-[70px]' : 'w-[210px]'
      }`}
    >
      {/* Top Collapse Button */}
      <div
        className={`flex h-[68px] items-center ${
          collapsed ? 'justify-center px-2' : 'justify-start px-5'
        }`}
      >
        <button
          type="button"
          id="sidebar-collapse-btn"
          onClick={onToggleCollapse}
          aria-label={collapsed ? '展開側邊欄' : '收合側邊欄'}
          title={collapsed ? '展開側邊欄' : '收合側邊欄'}
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-900/[0.05] hover:text-slate-900 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-slate-400/40 dark:text-[#8B92A5] dark:hover:bg-white/[0.06] dark:hover:text-white dark:focus-visible:ring-white/25"
        >
          <PanelLeft className="h-[18px] w-[18px]" strokeWidth={1.75} />
        </button>
      </div>

      {/* Navigation List */}
      <nav className="flex flex-1 flex-col gap-1.5 px-3 pt-1" aria-label="主要導覽">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;

          return (
            <button
              key={item.id}
              id={`nav-${item.id}`}
              type="button"
              onClick={() => onSelectTab(item.id)}
              title={collapsed ? item.label : undefined}
              className={`group relative flex h-[42px] cursor-pointer items-center rounded-xl text-[14px] font-medium transition-all duration-150 ${
                collapsed ? 'justify-center px-0' : 'gap-3 px-3.5'
              } ${
                isActive
                  ? 'bg-[#3B82F6]/[0.12] text-[#2563EB] dark:bg-[#3B82F6]/[0.13] dark:text-[#3B82F6]'
                  : 'text-slate-500 hover:bg-slate-900/[0.04] hover:text-slate-900 dark:text-[#8B92A5] dark:hover:bg-white/[0.04] dark:hover:text-[#E5E7EB]'
              }`}
            >
              {/* Left 3px bright blue active indicator bar */}
              {isActive && (
                <span
                  className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-[#3B82F6] shadow-[0_0_10px_rgba(59,130,246,0.65)]"
                  aria-hidden="true"
                />
              )}
              <Icon
                className={`h-[18px] w-[18px] shrink-0 transition-colors ${
                  isActive
                    ? 'text-[#2563EB] dark:text-[#3B82F6]'
                    : 'text-slate-500 group-hover:text-slate-900 dark:text-[#8B92A5] dark:group-hover:text-[#E5E7EB]'
                }`}
                strokeWidth={isActive ? 2 : 1.75}
              />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
