import {
  Activity,
  FileSliders,
  Globe,
  LayoutDashboard,
  Wrench,
} from 'lucide-react';
import type { NavTabId } from './Sidebar';

interface MobileTabBarProps {
  activeTab: NavTabId;
  onSelectTab: (tab: NavTabId) => void;
}

const MOBILE_NAV_ITEMS: Array<{
  id: NavTabId;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: '總覽', icon: LayoutDashboard },
  { id: 'connections', label: '帳本', icon: Activity },
  { id: 'proxies', label: '策略桶', icon: Globe },
  { id: 'config', label: '風控', icon: FileSliders },
  { id: 'tools', label: '校準', icon: Wrench },
];

export function MobileTabBar({ activeTab, onSelectTab }: MobileTabBarProps) {
  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center px-3.5 lg:hidden"
      style={{ paddingBottom: 'max(14px, env(safe-area-inset-bottom))' }}
    >
      <nav
        aria-label="行動版底部導覽"
        className="ios-glass-tabbar pointer-events-auto flex w-full max-w-[420px] items-center justify-between gap-1 rounded-full p-1.5"
      >
        {MOBILE_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;

          return (
            <button
              key={item.id}
              id={`mobile-nav-${item.id}`}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full py-2 text-[10.5px] font-medium tracking-tight transition-all duration-200 active:scale-[0.94] ${
                isActive
                  ? 'ios-glass-tab-active text-[#2563EB] dark:text-[#60A5FA]'
                  : 'text-slate-500 hover:text-slate-900 dark:text-[#8B92A5] dark:hover:text-white'
              }`}
            >
              <Icon
                className={`h-[19px] w-[19px] transition-transform duration-200 ${
                  isActive
                    ? 'scale-[1.06] text-[#2563EB] dark:text-[#60A5FA]'
                    : 'text-slate-500 dark:text-[#9CA3AF]'
                }`}
                strokeWidth={isActive ? 2.15 : 1.75}
              />
              <span className="leading-none">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
