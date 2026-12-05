
import React, { useState } from 'react';
import type { View } from '../types';
import { formatMonthYear } from '../utils/helpers';
import Button from './ui/Button';
import { ChevronLeftIcon, ChevronRightIcon, EditIcon, ImportIcon, ShareIcon, CheckIcon, AlertTriangleIcon, SparklesIcon, FeatureShieldIcon, GoldAsterisk, SunIcon, MoonIcon } from './ui/Icons';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import MembershipModal from './MembershipModal';

interface HeaderProps {
  saveStatus?: 'saved' | 'saving' | 'error';
  currentMonthYear: string;
  onPreviousMonth: () => void;
  onNextMonth: () => void;
  onEdit: () => void;
  onShare: () => void;
  onImportExport: () => void;
  onRecommendations: () => void;
  onNextStepsSync?: () => void;
  onOpenLinkedAccounts?: () => void;
  view: View;
  setView: (view: View) => void;
  onLogout: () => Promise<void>;
  onSave?: () => Promise<void>;
  onOpenProfile?: () => void;
}

const Header: React.FC<HeaderProps> = ({ 
  saveStatus,
  currentMonthYear, 
  onPreviousMonth, 
  onNextMonth,
  onEdit,
  onShare,
  onImportExport,
  onRecommendations,
  onNextStepsSync,
  onOpenLinkedAccounts,
  view,
  setView,
  onLogout,
  onSave,
  onOpenProfile
}) => {
  const { user, isPremium, isSuperUser, accountType, businessName } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [isMembershipOpen, setIsMembershipOpen] = useState(false);

  const handlePremiumAction = (action: () => void) => {
    if (isPremium) {
      action();
    } else {
      setIsMembershipOpen(true);
    }
  };

  const SaveStatusIndicator = () => {
      if (!saveStatus) return null;
      if (saveStatus === 'saving') return <div className="text-[10px] flex items-center gap-1.5 text-blue-500 font-bold bg-blue-50 dark:bg-blue-900/20 px-3 py-1 rounded-full animate-pulse">CLOUD SYNCING...</div>;
      if (saveStatus === 'saved') return <div className="text-[10px] flex items-center gap-1.5 text-positive font-bold bg-green-50 dark:bg-green-900/20 px-3 py-1 rounded-full border border-green-100"><CheckIcon /> DATABASE SECURED</div>;
      return <button onClick={onSave} className="text-[10px] flex items-center gap-1.5 text-red-500 font-bold bg-red-50 dark:bg-red-900/20 px-3 py-1 rounded-full border border-red-100"><AlertTriangleIcon /> SYNC ERROR</button>;
  };

  return (
    <header className="bg-white dark:bg-gray-800 shadow-md p-4 mb-6 rounded-lg border-b-4 border-brand-primary">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-center">
        <div className="flex flex-col items-center lg:items-start">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-brand-primary dark:text-brand-light">WMCW Dashboard</h1>
            {isSuperUser && <div className="px-2 py-0.5 bg-brand-primary text-white text-[9px] font-black rounded uppercase tracking-tighter"><FeatureShieldIcon className="w-2.5 h-2.5 inline mr-1" /> System Admin</div>}
          </div>
          <div className="flex items-center gap-2 mt-2">
            <button 
              onClick={() => handlePremiumAction(onRecommendations)} 
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-gradient-to-r from-purple-600 to-indigo-600 text-white text-[10px] font-bold shadow-md hover:shadow-lg transition-all"
            >
              <SparklesIcon /> AI ADVISOR<GoldAsterisk className="text-white drop-shadow-none" />
            </button>
            <SaveStatusIndicator />
          </div>
        </div>
        
        <div className="flex items-center justify-center gap-3 flex-wrap">
            <div className="flex items-center gap-2 shrink-0">
                <button onClick={onPreviousMonth} className="p-2 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"><ChevronLeftIcon /></button>
                <span className="font-semibold text-base sm:text-lg w-32 text-center text-gray-900 dark:text-gray-100 whitespace-nowrap">{formatMonthYear(currentMonthYear)}</span>
                <button onClick={onNextMonth} className="p-2 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"><ChevronRightIcon /></button>
            </div>
            <div className="flex items-center bg-gray-100 dark:bg-gray-700 p-1 rounded-lg">
            {([
              { id: 'dashboard' as View, label: 'Dashboard', premium: false },
              { id: 'credit-review' as View, label: 'Credit Review', premium: true },
              { id: 'reports' as View, label: 'Reports', premium: false },
              ...(isSuperUser ? [{ id: 'admin' as View, label: 'Admin', premium: false }] : []),
            ]).map(item => (
                <button
                  key={item.id}
                  onClick={() => setView(item.id)}
                  className={`px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 ${view === item.id ? 'bg-brand-primary text-white shadow-sm' : 'text-gray-600 dark:text-gray-300 hover:bg-brand-light dark:hover:bg-gray-600'}`}
                >
                  <span>{item.label}</span>
                  {item.premium && (
                    <GoldAsterisk className={view === item.id ? 'text-amber-300 drop-shadow-none' : ''} />
                  )}
                </button>
            ))}
            </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap justify-center lg:justify-end">
             {/* Theme Toggle */}
             <button 
                onClick={toggleTheme}
                className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-500 dark:text-gray-400 transition-colors border border-transparent hover:border-gray-200 dark:hover:border-gray-600"
                title={theme === 'light' ? "Switch to Dark Mode" : "Switch to Light Mode"}
            >
                {theme === 'light' ? <MoonIcon /> : <SunIcon />}
            </button>

            {user && (
                <div className="flex items-center gap-3 border-r pr-4 border-gray-200 dark:border-gray-700">
                    <button 
                      onClick={onOpenProfile}
                      className="flex items-center gap-2 hover:opacity-80 transition-opacity p-1.5 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-700 text-left focus:outline-none border border-transparent hover:border-gray-200 dark:hover:border-gray-600"
                      title="User Profile, Account Type & Ticker Settings"
                    >
                        <div className="w-8 h-8 rounded-full bg-brand-light dark:bg-gray-700 flex items-center justify-center text-brand-primary dark:text-blue-400 font-bold text-xs shadow-inner">
                            {user.displayName?.charAt(0) || (accountType === 'business' ? 'B' : 'U')}
                        </div>
                        <div className="hidden sm:block">
                          <div className="flex items-center gap-1">
                            <span className="text-xs font-bold truncate max-w-[80px] text-gray-900 dark:text-gray-100 block">
                              {accountType === 'business' && businessName ? businessName.split(' ')[0] : (user.displayName?.split(' ')[0] || 'User')}
                            </span>
                            <span className={`text-[9px] font-extrabold px-1.5 py-0.2 rounded uppercase ${
                              accountType === 'business'
                                ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                                : 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                            }`}>
                              {accountType === 'business' ? 'Biz' : 'Pers'}
                            </span>
                          </div>
                          <span className="text-[9px] font-semibold text-brand-primary dark:text-brand-light block">Settings & Type</span>
                        </div>
                    </button>
                    <button onClick={onLogout} className="text-gray-500 hover:text-negative transition-colors p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30" title="Logout">
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg>
                    </button>
                </div>
            )}
            {onOpenLinkedAccounts && (
              <button
                onClick={() => handlePremiumAction(onOpenLinkedAccounts)}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl bg-gradient-to-r from-blue-700 via-indigo-700 to-purple-700 text-white shadow hover:shadow-md hover:opacity-95 transition-all"
                title="Link & Merge data from Spouse or Business Gmail accounts (Premium Feature)"
              >
                <span>🔗</span>
                <span className="hidden sm:inline">Linked Accounts</span>
                <span className="bg-white/20 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase">
                  Merge
                </span>
                <GoldAsterisk className="text-amber-300 drop-shadow-none" />
              </button>
            )}
            <Button onClick={onEdit} variant="primary"><EditIcon /> Edit</Button>
            {onNextStepsSync && (
              <button
                onClick={onNextStepsSync}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 text-white shadow hover:shadow-md hover:opacity-95 transition-all"
                title="1-Click Sync to Next Steps App"
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                </svg>
                <span>Sync Next Steps</span>
              </button>
            )}
            <Button onClick={() => handlePremiumAction(onShare)} variant="secondary" size="small"><ShareIcon /> <GoldAsterisk /></Button>
            <Button onClick={onImportExport} variant="secondary" size="small"><ImportIcon /></Button>
        </div>
      </div>
      <MembershipModal isOpen={isMembershipOpen} onClose={() => setIsMembershipOpen(false)} />
    </header>
  );
};

export default Header;
